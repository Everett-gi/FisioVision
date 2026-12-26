package br.com.fisiovision.content.editorial

import br.com.fisiovision.content.BodySystems
import br.com.fisiovision.platform.persistence.schema.tables.records.ContentVersionRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_STRUCTURE
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ACCOUNT
import br.com.fisiovision.platform.toDb
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** Tabelas editoriais. As regras ficam em [EditorialService]; aqui só leitura e escrita. */
@Repository
@Transactional
class EditorialStore(private val db: DSLContext, private val json: JsonMapper, private val clock: Clock) {
    private val v = CONTENT_VERSION
    private val openStates = listOf(VersionState.RASCUNHO, VersionState.EM_REVISAO, VersionState.APROVADO).map {
        it.name
    }

    @Transactional(readOnly = true)
    fun itemForConcept(kind: ContentKind, conceptId: String): String? = db.select(CONTENT_ITEM.ID).from(CONTENT_ITEM)
        .where(CONTENT_ITEM.KIND.eq(kind.name), CONTENT_ITEM.CONCEPT_ID.eq(conceptId)).fetchOne(CONTENT_ITEM.ID)

    @Transactional(readOnly = true)
    fun conceptExists(id: String) = db.fetchExists(ANATOMY_CONCEPT, ANATOMY_CONCEPT.ID.eq(id))

    fun createItem(kind: ContentKind, conceptId: String, setup: FichaSetup, actorId: String?): String {
        val id = UUID.randomUUID().toString()
        db.insertInto(CONTENT_ITEM)
            .set(CONTENT_ITEM.ID, id).set(CONTENT_ITEM.KIND, kind.name).set(CONTENT_ITEM.CONCEPT_ID, conceptId)
            .set(CONTENT_ITEM.CREATED_AT, now()).set(CONTENT_ITEM.CREATED_BY, actorId)
            .execute()
        setUp(id, conceptId, setup)
        return id
    }

    /** Tipo, grupo e se vira cartão. Devolve se mudou alguma coisa. */
    fun setUp(itemId: String, conceptId: String, setup: FichaSetup): Boolean {
        val type = (setup.type ?: guessType(conceptId)).name
        val cards = if (setup.cards) 1 else 0
        return db.update(CONTENT_ITEM).set(CONTENT_ITEM.FICHA_TYPE, type).set(CONTENT_ITEM.GROUP_NAME, setup.group)
            .set(CONTENT_ITEM.MAKES_CARDS, cards)
            .where(
                CONTENT_ITEM.ID.eq(itemId),
                CONTENT_ITEM.FICHA_TYPE.ne(type)
                    .or(CONTENT_ITEM.GROUP_NAME.isDistinctFrom(setup.group))
                    .or(CONTENT_ITEM.MAKES_CARDS.ne(cards)),
            ).execute() > 0
    }

    fun guessType(conceptId: String): FichaType {
        val model = db.select(ANATOMY_STRUCTURE.MODEL_ID).from(ANATOMY_STRUCTURE)
            .where(ANATOMY_STRUCTURE.CONCEPT_ID.eq(conceptId)).orderBy(ANATOMY_STRUCTURE.ID).limit(1)
            .fetchOne(ANATOMY_STRUCTURE.MODEL_ID)
        val name = db.select(ANATOMY_CONCEPT.NAME_EN).from(ANATOMY_CONCEPT).where(ANATOMY_CONCEPT.ID.eq(conceptId))
            .fetchOne(ANATOMY_CONCEPT.NAME_EN)
        return FichaType.guess(model?.let(BodySystems::of), name.orEmpty())
    }

    @Transactional(readOnly = true)
    fun typeOf(itemId: String): FichaType = db.select(CONTENT_ITEM.FICHA_TYPE).from(CONTENT_ITEM)
        .where(CONTENT_ITEM.ID.eq(itemId)).fetchOne { FichaType.valueOf(it[CONTENT_ITEM.FICHA_TYPE]!!) }!!

    /** Rascunho que veio com o app e em que ninguém mexeu: sem autor, nunca publicado e com as duas horas juntas. */
    @Transactional(readOnly = true)
    fun untouchedDraft(itemId: String): ContentVersionRecord? {
        val open = openVersion(itemId) ?: return null
        val item = db.selectFrom(CONTENT_ITEM).where(CONTENT_ITEM.ID.eq(itemId)).fetchOne()!!
        val lived = Duration.between(Instant.parse(open.createdAt), Instant.parse(open.updatedAt))
        return open.takeIf {
            item.createdBy == null && it.authorId == null && it.number == 1 && lived < Duration.ofSeconds(1)
        }
    }

    fun createVersion(
        itemId: String,
        draft: Draft,
        origin: VersionOrigin,
        actorId: String?,
        aiCheckedOn: String? = null,
    ): Int {
        val number =
            (db.select(DSL.max(v.NUMBER)).from(v).where(v.ITEM_ID.eq(itemId)).fetchOne(0, Int::class.java) ?: 0) + 1
        db.insertInto(v)
            .set(v.ITEM_ID, itemId).set(v.NUMBER, number).set(v.STATE, VersionState.RASCUNHO.name)
            .set(v.ORIGIN, origin.name).set(v.PAYLOAD, json.writeValueAsString(draft.fields))
            .set(v.AUTHOR_ID, actorId).set(v.CREATED_AT, now()).set(v.UPDATED_AT, now())
            .set(v.AI_CHECKED_ON, aiCheckedOn)
            .execute()
        writeReferences(itemId, number, draft.references)
        return number
    }

    /** Texto novo derruba a conferência da IA, a não ser que ela tenha lido este texto ([aiCheckedOn]). */
    fun replaceDraft(itemId: String, number: Int, draft: Draft, actorId: String?, aiCheckedOn: String?) {
        db.update(v).set(v.PAYLOAD, json.writeValueAsString(draft.fields)).set(v.UPDATED_AT, now())
            .set(v.AUTHOR_ID, actorId).set(v.AI_CHECKED_ON, aiCheckedOn)
            .where(v.ITEM_ID.eq(itemId), v.NUMBER.eq(number)).execute()
        db.deleteFrom(CONTENT_REFERENCE)
            .where(CONTENT_REFERENCE.ITEM_ID.eq(itemId), CONTENT_REFERENCE.NUMBER.eq(number)).execute()
        writeReferences(itemId, number, draft.references)
    }

    /** Igual a [replaceDraft], mas as duas horas ficam iguais: para o app, o rascunho continua sem edição de ninguém. */
    fun refreshDraft(itemId: String, number: Int, draft: Draft, aiCheckedOn: String?) {
        replaceDraft(itemId, number, draft, actorId = null, aiCheckedOn)
        db.update(v).set(v.CREATED_AT, v.UPDATED_AT).where(v.ITEM_ID.eq(itemId), v.NUMBER.eq(number)).execute()
    }

    @Transactional(readOnly = true)
    fun openVersion(itemId: String): ContentVersionRecord? =
        db.selectFrom(v).where(v.ITEM_ID.eq(itemId), v.STATE.`in`(openStates)).fetchOne()

    @Transactional(readOnly = true)
    fun publishedVersion(itemId: String): ContentVersionRecord? =
        db.selectFrom(v).where(v.ITEM_ID.eq(itemId), v.STATE.eq(VersionState.PUBLICADO.name)).fetchOne()

    fun setState(itemId: String, number: Int, state: VersionState, change: ContentVersionRecord.() -> Unit = {}) {
        val record = db.selectFrom(v).where(v.ITEM_ID.eq(itemId), v.NUMBER.eq(number)).fetchOne()!!
        record.state = state.name
        record.updatedAt = now()
        record.change()
        record.store()
    }

    fun publish(itemId: String, number: Int, actorId: String) {
        // A antiga sai antes: o índice único não deixa duas publicadas ao mesmo tempo.
        db.update(v).set(v.STATE, VersionState.ARQUIVADO.name).set(v.UPDATED_AT, now())
            .where(v.ITEM_ID.eq(itemId), v.STATE.eq(VersionState.PUBLICADO.name)).execute()
        setState(itemId, number, VersionState.PUBLICADO) {
            publishedAt = now()
            // Quem publica é quem conferiu.
            reviewerId = actorId
            reviewedAt = now()
        }
        db.update(CONTENT_ITEM).set(CONTENT_ITEM.PUBLISHED_VERSION, number).setNull(CONTENT_ITEM.ARCHIVED_AT)
            .where(CONTENT_ITEM.ID.eq(itemId)).execute()
    }

    fun archive(itemId: String) {
        db.update(v).set(v.STATE, VersionState.ARQUIVADO.name).set(v.UPDATED_AT, now())
            .where(v.ITEM_ID.eq(itemId), v.STATE.eq(VersionState.PUBLICADO.name)).execute()
        db.update(CONTENT_ITEM).setNull(CONTENT_ITEM.PUBLISHED_VERSION).set(CONTENT_ITEM.ARCHIVED_AT, now())
            .where(CONTENT_ITEM.ID.eq(itemId)).execute()
    }

    fun deleteDraft(itemId: String, number: Int) {
        db.deleteFrom(
            v,
        ).where(v.ITEM_ID.eq(itemId), v.NUMBER.eq(number), v.STATE.eq(VersionState.RASCUNHO.name)).execute()
        // Item que nunca foi publicado e ficou sem versão some junto.
        db.deleteFrom(CONTENT_ITEM)
            .where(CONTENT_ITEM.ID.eq(itemId), DSL.notExists(db.selectOne().from(v).where(v.ITEM_ID.eq(itemId))))
            .execute()
    }

    @Transactional(readOnly = true)
    fun item(itemId: String): ItemView? {
        val item = db.selectFrom(CONTENT_ITEM).where(CONTENT_ITEM.ID.eq(itemId)).fetchOne() ?: return null
        val type = FichaType.valueOf(item.fichaType!!)
        return ItemView(
            item.id,
            ContentKind.valueOf(item.kind),
            type,
            type.fields,
            item.groupName,
            item.conceptId,
            item.conceptId?.let(::conceptName),
            item.archivedAt != null,
            openVersion(itemId)?.let(::view),
            publishedVersion(itemId)?.let(::view),
        )
    }

    @Transactional(readOnly = true)
    fun summaries(state: VersionState?): List<ItemSummary> {
        val open = v.`as`("aberta")
        val rows = db.select(
            CONTENT_ITEM.ID, CONTENT_ITEM.KIND, CONTENT_ITEM.CONCEPT_ID, CONTENT_ITEM.PUBLISHED_VERSION,
            CONTENT_ITEM.ARCHIVED_AT, open.STATE, open.ORIGIN, open.NUMBER, open.UPDATED_AT,
        ).from(CONTENT_ITEM)
            .leftJoin(open).on(open.ITEM_ID.eq(CONTENT_ITEM.ID), open.STATE.`in`(openStates))
            .apply { if (state != null) where(open.STATE.eq(state.name)) }
            .orderBy(open.UPDATED_AT.desc().nullsLast(), CONTENT_ITEM.CREATED_AT.desc())
            .fetch()
        val names = conceptNames(rows.mapNotNull { it[CONTENT_ITEM.CONCEPT_ID] })
        return rows.map {
            ItemSummary(
                it[CONTENT_ITEM.ID]!!, ContentKind.valueOf(it[CONTENT_ITEM.KIND]!!), it[CONTENT_ITEM.CONCEPT_ID],
                names[it[CONTENT_ITEM.CONCEPT_ID]],
                it[open.STATE]?.let(VersionState::valueOf)
                    ?: it[CONTENT_ITEM.PUBLISHED_VERSION]?.let { VersionState.PUBLICADO },
                it[open.ORIGIN]?.let(VersionOrigin::valueOf),
                it[open.NUMBER],
                it[CONTENT_ITEM.PUBLISHED_VERSION],
                it[open.UPDATED_AT],
                it[CONTENT_ITEM.ARCHIVED_AT] != null,
            )
        }
    }

    @Transactional(readOnly = true)
    fun published(kind: ContentKind, conceptId: String): PublishedView? {
        val itemId = itemForConcept(kind, conceptId) ?: return null
        val item = db.selectFrom(CONTENT_ITEM).where(CONTENT_ITEM.ID.eq(itemId)).fetchOne()!!
        return publishedVersion(itemId)?.let {
            PublishedView(
                conceptId,
                FichaType.valueOf(item.fichaType!!),
                item.groupName,
                it.number,
                it.publishedAt!!,
                it.aiCheckedOn,
                fields(it),
                references(it.itemId, it.number),
            )
        }
    }

    /** Todas, com o texto inteiro, em duas consultas. É o que o app leva para ler sem internet. */
    @Transactional(readOnly = true)
    fun publishedInFull(kind: ContentKind): List<PublishedView> {
        val r = CONTENT_REFERENCE
        val references = db.select(r.asterisk()).from(r)
            .join(v).on(v.ITEM_ID.eq(r.ITEM_ID), v.NUMBER.eq(r.NUMBER), v.STATE.eq(VersionState.PUBLICADO.name))
            .orderBy(r.FIELD, r.SOURCE_ID, r.PAGE_START).fetchInto(r)
            .groupBy({ it.itemId }) { Reference(it.field, it.sourceId, it.pageStart, it.pageEnd) }
        return db.select(CONTENT_ITEM.CONCEPT_ID, CONTENT_ITEM.FICHA_TYPE, CONTENT_ITEM.GROUP_NAME, v.asterisk())
            .from(v).join(CONTENT_ITEM).on(CONTENT_ITEM.ID.eq(v.ITEM_ID))
            .where(CONTENT_ITEM.KIND.eq(kind.name), v.STATE.eq(VersionState.PUBLICADO.name))
            .orderBy(CONTENT_ITEM.CONCEPT_ID).fetch { row ->
                val version = row.into(v)
                PublishedView(
                    row[CONTENT_ITEM.CONCEPT_ID]!!,
                    FichaType.valueOf(row[CONTENT_ITEM.FICHA_TYPE]!!),
                    row[CONTENT_ITEM.GROUP_NAME],
                    version.number,
                    version.publishedAt!!,
                    version.aiCheckedOn,
                    fields(version),
                    references[version.itemId].orEmpty(),
                )
            }
    }

    /** Todas, sem o texto: são mais de mil, e o celular baixa a lista a cada visita. */
    @Transactional(readOnly = true)
    fun published(kind: ContentKind): List<PublishedEntry> = db.select(CONTENT_ITEM.CONCEPT_ID, v.PAYLOAD)
        .from(v).join(CONTENT_ITEM).on(CONTENT_ITEM.ID.eq(v.ITEM_ID))
        .where(CONTENT_ITEM.KIND.eq(kind.name), v.STATE.eq(VersionState.PUBLICADO.name))
        .orderBy(CONTENT_ITEM.CONCEPT_ID)
        .fetch {
            val fields: Map<String, String> = json.readValue(it[v.PAYLOAD]!!)
            PublishedEntry(it[CONTENT_ITEM.CONCEPT_ID]!!, fields.filterKeys(PLACES::contains))
        }

    @Transactional(readOnly = true)
    fun sourcePageCount(sourceId: String): Int? =
        db.fetchValue("select max(page_count) from source_file where source_id = ?", sourceId)?.let {
            (it as Number).toInt()
        }

    @Transactional(readOnly = true)
    fun sourceExists(sourceId: String) = db.fetchExists(db.selectOne().from("source").where("id = ?", sourceId))

    private fun view(record: ContentVersionRecord) = VersionView(
        record.number, VersionState.valueOf(record.state), VersionOrigin.valueOf(record.origin), fields(record),
        references(
            record.itemId,
            record.number,
        ),
        record.authorId?.let(::userName), record.updatedAt, record.submittedAt,
        record.reviewerId?.let(::userName), record.reviewedAt, record.reviewNote, record.publishedAt,
        record.aiCheckedOn,
    )

    fun fields(record: ContentVersionRecord): Map<String, String> = json.readValue(record.payload)

    private fun references(itemId: String, number: Int): List<Reference> = db.selectFrom(CONTENT_REFERENCE)
        .where(CONTENT_REFERENCE.ITEM_ID.eq(itemId), CONTENT_REFERENCE.NUMBER.eq(number))
        .orderBy(CONTENT_REFERENCE.FIELD, CONTENT_REFERENCE.SOURCE_ID, CONTENT_REFERENCE.PAGE_START)
        .fetch { Reference(it.field, it.sourceId, it.pageStart, it.pageEnd) }

    private fun writeReferences(itemId: String, number: Int, references: List<Reference>) {
        references.distinctBy { listOf(it.field, it.sourceId, it.pageStart) }.forEach {
            db.insertInto(
                CONTENT_REFERENCE,
            ).values(itemId, number, it.field, it.sourceId, it.pageStart, it.pageEnd).execute()
        }
    }

    // Conta excluída deixa o registro sem nome: o identificador sozinho já não aponta para ninguém.
    @Transactional(readOnly = true)
    fun userName(id: String): String = db.select(
        USER_ACCOUNT.DISPLAY_NAME,
    ).from(USER_ACCOUNT).where(USER_ACCOUNT.ID.eq(id)).fetchOne(USER_ACCOUNT.DISPLAY_NAME)
        ?: "Conta excluída"

    private fun conceptName(id: String) = conceptNames(listOf(id))[id]

    private fun conceptNames(ids: Collection<String>): Map<String, String> =
        db.select(ANATOMY_CONCEPT.ID, ANATOMY_CONCEPT.NAME_PT, ANATOMY_CONCEPT.NAME_LA, ANATOMY_CONCEPT.NAME_EN)
            .from(ANATOMY_CONCEPT).where(ANATOMY_CONCEPT.ID.`in`(ids))
            .fetch().associate {
                it[ANATOMY_CONCEPT.ID]!! to
                    (it[ANATOMY_CONCEPT.NAME_PT] ?: it[ANATOMY_CONCEPT.NAME_LA] ?: it[ANATOMY_CONCEPT.NAME_EN]!!)
            }

    private fun now() = clock.instant().toDb()

    private companion object {
        /** O que o laboratório usa para dizer, no osso, qual ponta do músculo é a origem. */
        val PLACES = setOf("origem", "insercao")
    }
}
