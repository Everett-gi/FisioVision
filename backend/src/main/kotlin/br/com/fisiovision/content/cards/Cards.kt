package br.com.fisiovision.content.cards

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.BodySystems
import br.com.fisiovision.content.CardField
import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.StructureName
import br.com.fisiovision.content.StudyCard
import br.com.fisiovision.content.StudyCards
import br.com.fisiovision.content.editorial.ContentKind
import br.com.fisiovision.content.editorial.VersionState
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_STRUCTURE
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.FLASHCARD
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.TAXONOMY_NODE
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.util.UUID

enum class CardState { RASCUNHO, PUBLICADO, ARQUIVADO }

/** O cartão como o dono vê na conferência. `answer` nulo: a ficha publicada não tem mais esse campo. */
data class CardView(
    val id: String,
    val itemId: String,
    val conceptId: String,
    val structure: StructureName,
    val regionId: String?,
    val systemId: String?,
    /** Nós da taxonomia abaixo da região, do mais específico ao mais geral. */
    val topicIds: List<String>,
    val field: CardField,
    val question: String,
    val answer: String?,
    val sources: List<CardSource>,
    val state: CardState,
    val contentRevision: Int,
    val publishedAt: String?,
    /** Pode ir ao ar agora: a ficha está publicada e o campo tem texto e fonte. */
    val ready: Boolean,
)

data class GenerationReport(val created: Int, val existing: Int)

/**
 * Cartões nascem das fichas publicadas, como rascunho, e só aparecem para quem estuda depois que o dono
 * confere e publica. A resposta é sempre o texto publicado da ficha, nunca uma cópia.
 */
@Service
@Transactional
class CardService(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val audit: AuditLog,
    private val clock: Clock,
) : StudyCards {
    private val f = FLASHCARD

    /** Rascunho para cada campo preenchido das fichas publicadas que ainda não tem cartão. */
    fun generate(actorId: String): GenerationReport {
        val report = createDrafts(DSL.trueCondition(), actorId)
        audit.record(AuditAction.CARTOES_GERADOS, actorId, null, detail = "${report.created} rascunhos")
        return report
    }

    /**
     * Chamado quando uma ficha é publicada. Cria rascunho para campo novo. Com [contentChange], os cartões
     * cujo texto mudou voltam a ser novos para todos; sem ele, cada aluno mantém o progresso.
     */
    fun fichaPublished(
        itemId: String,
        before: Map<String, String>,
        after: Map<String, String>,
        contentChange: Boolean,
        actorId: String,
    ) {
        createDrafts(CONTENT_ITEM.ID.eq(itemId), actorId)
        if (!contentChange) return
        val changed = CardField.entries.map { it.key }.filter {
            before[it].orEmpty().trim() !=
                after[it].orEmpty().trim()
        }
        if (changed.isEmpty()) return
        db.update(f).set(f.CONTENT_REVISION, f.CONTENT_REVISION.plus(1)).set(f.UPDATED_AT, now())
            .where(f.ITEM_ID.eq(itemId), f.FIELD.`in`(changed)).execute()
    }

    fun publish(ids: Collection<String>, actorId: String): Int {
        if (ids.isEmpty()) throw RuleException("NADA_ESCOLHIDO", "Escolha pelo menos um cartão.")
        val cards = views(f.ID.`in`(ids)).associateBy { it.id }
        val missing = ids.filter { it !in cards }
        if (missing.isNotEmpty()) {
            throw NotFoundException(
                "CARTAO_NAO_ENCONTRADO",
                "Cartão que não existe: ${missing.first()}",
            )
        }
        val notReady = cards.values.filterNot { it.ready }
        if (notReady.isNotEmpty()) {
            throw RuleException(
                "CARTAO_SEM_RESPOSTA",
                "A ficha de ${notReady.first().structure.text} não tem ${notReady.first().field.key} publicado com fonte.",
            )
        }
        val toPublish = cards.values.filter { it.state != CardState.PUBLICADO }.map { it.id }
        db.update(f).set(f.STATE, CardState.PUBLICADO.name).set(f.PUBLISHED_AT, now()).set(f.PUBLISHED_BY, actorId)
            .set(f.UPDATED_AT, now()).where(f.ID.`in`(toPublish)).execute()
        toPublish.forEach { audit.record(AuditAction.CARTAO_PUBLICADO, actorId, it) }
        return toPublish.size
    }

    /** Sai do estudo de todos. O histórico de quem já estudou continua guardado. */
    fun archive(id: String, actorId: String) {
        val card = view(id) ?: throw NotFoundException("CARTAO_NAO_ENCONTRADO", "Este cartão não existe.")
        if (card.state == CardState.ARQUIVADO) return
        db.update(f).set(f.STATE, CardState.ARQUIVADO.name).set(f.UPDATED_AT, now()).where(f.ID.eq(id)).execute()
        audit.record(AuditAction.CARTAO_ARQUIVADO, actorId, id)
    }

    @Transactional(readOnly = true)
    fun list(state: CardState?): List<CardView> = views(state?.let { f.STATE.eq(it.name) } ?: DSL.trueCondition())

    @Transactional(readOnly = true)
    fun view(id: String): CardView? = views(f.ID.eq(id)).firstOrNull()

    @Transactional(readOnly = true)
    override fun published(): List<StudyCard> = views(f.STATE.eq(CardState.PUBLICADO.name)).mapNotNull(::toStudy)

    @Transactional(readOnly = true)
    override fun published(id: String): StudyCard? =
        views(f.ID.eq(id).and(f.STATE.eq(CardState.PUBLICADO.name))).firstOrNull()?.let(::toStudy)

    private fun toStudy(card: CardView): StudyCard? {
        if (!card.ready) return null
        return StudyCard(
            card.id, card.conceptId, card.structure, card.regionId, card.systemId, card.topicIds, card.field,
            card.question, card.answer!!, card.sources, card.contentRevision,
        )
    }

    private fun createDrafts(scope: Condition, actorId: String): GenerationReport {
        val fichas = db.select(CONTENT_ITEM.ID, CONTENT_VERSION.PAYLOAD).from(CONTENT_ITEM)
            .join(CONTENT_VERSION).on(
                CONTENT_VERSION.ITEM_ID.eq(CONTENT_ITEM.ID),
                CONTENT_VERSION.STATE.eq(VersionState.PUBLICADO.name),
            )
            .where(CONTENT_ITEM.KIND.eq(ContentKind.FICHA_ANATOMICA.name), CONTENT_ITEM.ARCHIVED_AT.isNull, scope)
            .and(CONTENT_ITEM.MAKES_CARDS.eq(1))
            .fetch()
        val existing = db.select(f.ITEM_ID, f.FIELD).from(f).fetch().map { it[f.ITEM_ID] to it[f.FIELD] }.toSet()
        var created = 0
        var already = 0
        for (ficha in fichas) {
            val itemId = ficha[CONTENT_ITEM.ID]!!
            val fields: Map<String, String> = json.readValue(ficha[CONTENT_VERSION.PAYLOAD]!!)
            for (field in CardField.entries.filter { fields[it.key].orEmpty().isNotBlank() }) {
                if (itemId to field.key in existing) {
                    already++
                    continue
                }
                db.insertInto(f)
                    .set(f.ID, UUID.randomUUID().toString()).set(f.ITEM_ID, itemId).set(f.FIELD, field.key)
                    .set(f.STATE, CardState.RASCUNHO.name).set(f.CREATED_AT, now()).set(f.CREATED_BY, actorId)
                    .set(f.UPDATED_AT, now())
                    .execute()
                created++
            }
        }
        return GenerationReport(created, already)
    }

    private fun views(condition: Condition): List<CardView> {
        val v = CONTENT_VERSION
        val rows = db.select(
            f.ID, f.ITEM_ID, f.FIELD, f.STATE, f.CONTENT_REVISION, f.PUBLISHED_AT, CONTENT_ITEM.CONCEPT_ID,
            CONTENT_ITEM.ARCHIVED_AT, v.NUMBER, v.PAYLOAD,
        ).from(f)
            .join(CONTENT_ITEM).on(CONTENT_ITEM.ID.eq(f.ITEM_ID))
            .leftJoin(v).on(v.ITEM_ID.eq(f.ITEM_ID), v.STATE.eq(VersionState.PUBLICADO.name))
            .where(condition)
            .fetch()
        if (rows.isEmpty()) return emptyList()
        val concepts = db.select(
            ANATOMY_CONCEPT.ID,
            ANATOMY_CONCEPT.NAME_PT,
            ANATOMY_CONCEPT.NAME_LA,
            ANATOMY_CONCEPT.NAME_EN,
            ANATOMY_CONCEPT.REGION_ID,
        )
            .from(ANATOMY_CONCEPT).where(ANATOMY_CONCEPT.ID.`in`(rows.map { it[CONTENT_ITEM.CONCEPT_ID] }))
            .fetch().associateBy { it[ANATOMY_CONCEPT.ID]!! }
        val systems = db.select(ANATOMY_STRUCTURE.CONCEPT_ID, ANATOMY_STRUCTURE.MODEL_ID).from(ANATOMY_STRUCTURE)
            .where(ANATOMY_STRUCTURE.CONCEPT_ID.`in`(concepts.keys)).orderBy(ANATOMY_STRUCTURE.ID.desc()).fetch()
            .associate { it[ANATOMY_STRUCTURE.CONCEPT_ID]!! to BodySystems.of(it[ANATOMY_STRUCTURE.MODEL_ID]!!) }
        val references = db.select(
            CONTENT_REFERENCE.ITEM_ID,
            CONTENT_REFERENCE.NUMBER,
            CONTENT_REFERENCE.FIELD,
            CONTENT_REFERENCE.SOURCE_ID,
            CONTENT_REFERENCE.PAGE_START,
            CONTENT_REFERENCE.PAGE_END,
            SOURCE.TITLE,
        ).from(CONTENT_REFERENCE).join(SOURCE).on(SOURCE.ID.eq(CONTENT_REFERENCE.SOURCE_ID))
            .join(v).on(
                v.ITEM_ID.eq(CONTENT_REFERENCE.ITEM_ID),
                v.NUMBER.eq(CONTENT_REFERENCE.NUMBER),
                v.STATE.eq(VersionState.PUBLICADO.name),
            )
            .where(CONTENT_REFERENCE.ITEM_ID.`in`(rows.map { it[f.ITEM_ID] }.distinct()))
            .orderBy(CONTENT_REFERENCE.SOURCE_ID, CONTENT_REFERENCE.PAGE_START)
            .fetch().groupBy({ it[CONTENT_REFERENCE.ITEM_ID]!! to it[CONTENT_REFERENCE.FIELD]!! }) {
                CardSource(
                    it[CONTENT_REFERENCE.SOURCE_ID]!!,
                    it[SOURCE.TITLE]!!,
                    it[CONTENT_REFERENCE.PAGE_START]!!,
                    it[CONTENT_REFERENCE.PAGE_END]!!,
                )
            }
        // A taxonomia muda pela administração; lida a cada consulta (são poucas dezenas de nós).
        val parents = db.select(TAXONOMY_NODE.ID, TAXONOMY_NODE.PARENT_ID).from(TAXONOMY_NODE).fetch()
            .associate { it[TAXONOMY_NODE.ID]!! to it[TAXONOMY_NODE.PARENT_ID] }
        val chain = { node: String -> generateSequence(node) { parents[it] }.take(MAX_DEPTH).toList() }
        return rows.map { row ->
            val field = CardField.of(row[f.FIELD]!!)
            val itemId = row[f.ITEM_ID]!!
            val conceptId = row[CONTENT_ITEM.CONCEPT_ID]!!
            val concept = concepts[conceptId]
            val fields: Map<String, String> = row[v.PAYLOAD]?.let { json.readValue(it) } ?: emptyMap()
            val answer = fields[field.key]?.takeIf { it.isNotBlank() && row[CONTENT_ITEM.ARCHIVED_AT] == null }
            val sources = references[itemId to field.key].orEmpty()
            CardView(
                id = row[f.ID]!!,
                itemId = itemId,
                conceptId = conceptId,
                structure = when {
                    concept?.get(
                        ANATOMY_CONCEPT.NAME_PT,
                    ) != null -> StructureName(concept[ANATOMY_CONCEPT.NAME_PT]!!, "pt-BR")

                    concept?.get(
                        ANATOMY_CONCEPT.NAME_LA,
                    ) != null -> StructureName(concept[ANATOMY_CONCEPT.NAME_LA]!!, "la")

                    else -> StructureName(concept?.get(ANATOMY_CONCEPT.NAME_EN) ?: conceptId, "en")
                },
                regionId = concept?.get(ANATOMY_CONCEPT.REGION_ID)?.let { chain(it).last() },
                systemId = systems[conceptId],
                topicIds = concept?.get(ANATOMY_CONCEPT.REGION_ID)?.let { chain(it).dropLast(1) }.orEmpty(),
                field = field,
                question = field.question,
                answer = answer,
                sources = if (answer == null) emptyList() else sources,
                state = CardState.valueOf(row[f.STATE]!!),
                contentRevision = row[f.CONTENT_REVISION]!!,
                publishedAt = row[f.PUBLISHED_AT],
                ready = answer != null && sources.isNotEmpty(),
            )
        }.sortedWith(compareBy({ it.structure.text.lowercase() }, { it.field.ordinal }))
    }

    private fun now() = clock.instant().toDb()

    private companion object {
        const val MAX_DEPTH = 10
    }
}
