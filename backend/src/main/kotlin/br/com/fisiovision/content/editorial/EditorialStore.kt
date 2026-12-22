package br.com.fisiovision.content.editorial

import br.com.fisiovision.platform.persistence.schema.tables.records.ContentVersionRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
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

    fun createItem(kind: ContentKind, conceptId: String, actorId: String?): String {
        val id = UUID.randomUUID().toString()
        db.insertInto(CONTENT_ITEM)
            .set(CONTENT_ITEM.ID, id).set(CONTENT_ITEM.KIND, kind.name).set(CONTENT_ITEM.CONCEPT_ID, conceptId)
            .set(CONTENT_ITEM.CREATED_AT, now()).set(CONTENT_ITEM.CREATED_BY, actorId)
            .execute()
        return id
    }

    fun createVersion(itemId: String, draft: Draft, origin: VersionOrigin, actorId: String?): Int {
        val number =
            (db.select(DSL.max(v.NUMBER)).from(v).where(v.ITEM_ID.eq(itemId)).fetchOne(0, Int::class.java) ?: 0) + 1
        db.insertInto(v)
            .set(v.ITEM_ID, itemId).set(v.NUMBER, number).set(v.STATE, VersionState.RASCUNHO.name)
            .set(v.ORIGIN, origin.name).set(v.PAYLOAD, json.writeValueAsString(draft.fields))
            .set(v.AUTHOR_ID, actorId).set(v.CREATED_AT, now()).set(v.UPDATED_AT, now())
            .execute()
        writeReferences(itemId, number, draft.references)
        return number
    }

    fun replaceDraft(itemId: String, number: Int, draft: Draft) {
        db.update(v).set(v.PAYLOAD, json.writeValueAsString(draft.fields)).set(v.UPDATED_AT, now())
            .where(v.ITEM_ID.eq(itemId), v.NUMBER.eq(number)).execute()
        db.deleteFrom(CONTENT_REFERENCE)
            .where(CONTENT_REFERENCE.ITEM_ID.eq(itemId), CONTENT_REFERENCE.NUMBER.eq(number)).execute()
        writeReferences(itemId, number, draft.references)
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
        return ItemView(
            item.id,
            ContentKind.valueOf(item.kind),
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
        return publishedVersion(itemId)?.let { published(conceptId, it) }
    }

    @Transactional(readOnly = true)
    fun published(kind: ContentKind): List<PublishedView> = db.select(CONTENT_ITEM.CONCEPT_ID, v.asterisk())
        .from(v).join(CONTENT_ITEM).on(CONTENT_ITEM.ID.eq(v.ITEM_ID))
        .where(CONTENT_ITEM.KIND.eq(kind.name), v.STATE.eq(VersionState.PUBLICADO.name))
        .orderBy(CONTENT_ITEM.CONCEPT_ID)
        .fetch { published(it[CONTENT_ITEM.CONCEPT_ID]!!, it.into(v)) }

    private fun published(conceptId: String, version: ContentVersionRecord) = PublishedView(
        conceptId,
        version.number,
        version.publishedAt!!,
        fields(version),
        references(version.itemId, version.number),
    )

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
}
