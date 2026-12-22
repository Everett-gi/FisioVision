package br.com.fisiovision.content.diagrams

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.QuestionText
import br.com.fisiovision.content.editorial.ContentKind
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.content.editorial.VersionState
import br.com.fisiovision.content.questions.Concepts
import br.com.fisiovision.content.questions.QuestionState
import br.com.fisiovision.content.questions.checkReference
import br.com.fisiovision.platform.persistence.schema.tables.records.DiagramVersionRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.DIAGRAM
import br.com.fisiovision.platform.persistence.schema.tables.references.DIAGRAM_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.TAXONOMY_NODE
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.util.UUID

/**
 * Mapas e linhas do tempo do dono. Mesmo ciclo da questão: rascunho, conferência, publicação; a versão
 * publicada não muda. Toda ligação diz o que significa; relação cruzada, nota e evento precisam de fonte.
 */
@Service
@Transactional
class DiagramService(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val editorial: EditorialStore,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    private val d = DIAGRAM
    private val v = DIAGRAM_VERSION

    fun create(kind: DiagramKind, title: String, actorId: String): DiagramAdminView {
        val id = UUID.randomUUID().toString()
        insertManual(id, kind, DiagramDraft(title(title), null, null, DiagramBody()), actorId)
        audit.record(AuditAction.DIAGRAMA_CRIADO, actorId, id)
        return view(id)!!
    }

    /** Mapa ou linha do tempo que vem com o app: rascunho sem autor, com as mesmas regras da tela. */
    fun importDraft(id: String, kind: DiagramKind, draft: DiagramDraft) {
        insertManual(id, kind, checked(kind, draft), actorId = null)
        audit.record(AuditAction.DIAGRAMA_CRIADO, actorId = null, targetId = id, detail = "veio com o app")
    }

    fun edit(id: String, draft: DiagramDraft, actorId: String): DiagramAdminView {
        val diagram = require(id)
        val open =
            openVersion(id)
                ?: throw RuleException("ESTADO_ERRADO", "Só rascunho pode ser editado. Comece uma versão nova.")
        val clean = checked(DiagramKind.valueOf(diagram.kind), draft)
        db.update(v).set(v.TITLE, clean.title).set(v.DESCRIPTION, clean.description)
            .set(v.TAXONOMY_ID, clean.taxonomyId).set(v.PAYLOAD, json.writeValueAsString(clean.body))
            .set(v.UPDATED_AT, now()).where(v.DIAGRAM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        audit.record(AuditAction.DIAGRAMA_EDITADO, actorId, id)
        return view(id)!!
    }

    fun publish(id: String, actorId: String): DiagramAdminView {
        val diagram = require(id)
        val open = openVersion(id) ?: throw RuleException("ESTADO_ERRADO", "Não há rascunho para publicar.")
        DiagramRules.problems(DiagramKind.valueOf(diagram.kind), body(open)).firstOrNull()?.let {
            throw RuleException("DIAGRAMA_INCOMPLETO", it)
        }
        db.update(v).set(v.STATE, QuestionState.ARQUIVADO.name).set(v.UPDATED_AT, now())
            .where(v.DIAGRAM_ID.eq(id), v.STATE.eq(QuestionState.PUBLICADO.name)).execute()
        db.update(v).set(v.STATE, QuestionState.PUBLICADO.name).set(v.PUBLISHED_AT, now()).set(v.PUBLISHED_BY, actorId)
            .set(v.UPDATED_AT, now()).where(v.DIAGRAM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        db.update(
            d,
        ).set(d.PUBLISHED_VERSION, open.number).set(d.ARCHIVED_AT, null as String?).where(d.ID.eq(id)).execute()
        audit.record(AuditAction.DIAGRAMA_PUBLICADO, actorId, id, detail = "versão ${open.number}")
        return view(id)!!
    }

    fun startRevision(id: String, actorId: String): DiagramAdminView {
        require(id)
        if (openVersion(id) != null) throw RuleException("JA_EM_TRABALHO", "Já há um rascunho.")
        val published =
            publishedVersion(id) ?: throw RuleException("NADA_PUBLICADO", "Não há versão publicada para revisar.")
        insertVersion(id, latest(id) + 1, draftOf(published), actorId)
        return view(id)!!
    }

    fun discard(id: String, actorId: String) {
        require(id)
        val open = openVersion(id) ?: throw RuleException("ESTADO_ERRADO", "Não há rascunho para descartar.")
        db.deleteFrom(v).where(v.DIAGRAM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        if (!db.fetchExists(v, v.DIAGRAM_ID.eq(id))) db.deleteFrom(d).where(d.ID.eq(id)).execute()
        audit.record(AuditAction.DIAGRAMA_EDITADO, actorId, id, detail = "rascunho descartado")
    }

    fun archive(id: String, actorId: String) {
        if (require(id).publishedVersion == null) throw RuleException("NADA_PUBLICADO", "Não há versão publicada.")
        db.update(d).set(d.ARCHIVED_AT, now()).where(d.ID.eq(id)).execute()
        audit.record(AuditAction.DIAGRAMA_ARQUIVADO, actorId, id)
    }

    fun restore(id: String, actorId: String) {
        require(id)
        db.update(d).set(d.ARCHIVED_AT, null as String?).where(d.ID.eq(id)).execute()
        audit.record(AuditAction.DIAGRAMA_PUBLICADO, actorId, id, detail = "volta ao ar")
    }

    /**
     * Para cada região, um mapa de inervação em rascunho, tirado das fichas publicadas: nervo (o texto da
     * ficha) e os músculos que ele inerva, cada ligação com a fonte e a página da ficha. Mapa já gerado
     * ganha rascunho novo só se o conteúdo mudou; a versão no ar continua até o dono conferir.
     */
    fun generate(actorId: String): DiagramGenerationReport {
        val fichas = inervations()
        val regions = db.select(TAXONOMY_NODE.ID, TAXONOMY_NODE.NAME).from(TAXONOMY_NODE)
            .where(TAXONOMY_NODE.PARENT_ID.isNull).orderBy(TAXONOMY_NODE.POSITION).fetch()
        var created = 0
        var updated = 0
        var unchanged = 0
        var empty = 0
        for (region in regions) {
            val regionId = region[TAXONOMY_NODE.ID]!!
            val here = fichas.filter { it.regionId == regionId }
            if (here.isEmpty()) {
                empty++
                continue
            }
            val draft =
                DiagramDraft(
                    "Inervação dos músculos: ${region[TAXONOMY_NODE.NAME]}",
                    DESCRIPTION,
                    regionId,
                    mapOf(here),
                )
            val key = "inervacao:$regionId"
            val existing = db.selectFrom(d).where(d.GENERATED_KEY.eq(key)).fetchOne()
            if (existing == null) {
                val id = UUID.randomUUID().toString()
                db.insertInto(
                    d,
                ).set(d.ID, id).set(d.KIND, DiagramKind.MAPA.name).set(d.ORIGIN, DiagramOrigin.FICHA.name)
                    .set(d.GENERATED_KEY, key).set(d.CREATED_AT, now()).set(d.CREATED_BY, actorId).execute()
                insertVersion(id, 1, draft, actorId)
                created++
                continue
            }
            val current = openVersion(existing.id) ?: publishedVersion(existing.id)
            if (current != null && body(current) == draft.body) {
                unchanged++
                continue
            }
            val open = openVersion(existing.id)
            if (open != null) {
                db.update(
                    v,
                ).set(v.PAYLOAD, json.writeValueAsString(draft.body)).set(v.TITLE, draft.title).set(v.UPDATED_AT, now())
                    .where(v.DIAGRAM_ID.eq(existing.id), v.NUMBER.eq(open.number)).execute()
            } else {
                insertVersion(existing.id, latest(existing.id) + 1, draft, actorId)
            }
            updated++
        }
        audit.record(AuditAction.DIAGRAMA_CRIADO, actorId, null, detail = "gerados $created, atualizados $updated")
        return DiagramGenerationReport(created, updated, unchanged, empty)
    }

    @Transactional(readOnly = true)
    fun list(): List<DiagramSummary> {
        val rows = db.select(
            d.ID, d.KIND, d.ORIGIN, d.PUBLISHED_VERSION, d.ARCHIVED_AT,
            v.NUMBER, v.STATE, v.TITLE, v.PAYLOAD, v.UPDATED_AT,
        ).from(d).join(v)
            .on(v.DIAGRAM_ID.eq(d.ID), v.STATE.`in`(QuestionState.RASCUNHO.name, QuestionState.PUBLICADO.name))
            .fetch()
        return rows.groupBy { it[d.ID]!! }.map { (_, versions) ->
            val row = versions.firstOrNull { it[v.STATE] == QuestionState.RASCUNHO.name } ?: versions.first()
            val kind = DiagramKind.valueOf(row[d.KIND]!!)
            val draft = row[v.STATE] == QuestionState.RASCUNHO.name
            DiagramSummary(
                id = row[d.ID]!!,
                kind = kind,
                origin = DiagramOrigin.valueOf(row[d.ORIGIN]!!),
                title = row[v.TITLE]!!,
                state = row[d.ARCHIVED_AT]?.let { QuestionState.ARQUIVADO } ?: QuestionState.valueOf(row[v.STATE]!!),
                number = row[v.NUMBER]!!,
                publishedNumber = row[d.PUBLISHED_VERSION],
                archived = row[d.ARCHIVED_AT] != null,
                ready = draft && DiagramRules.problems(kind, json.readValue(row[v.PAYLOAD]!!)).isEmpty(),
                updatedAt = row[v.UPDATED_AT]!!,
            )
        }.sortedBy { it.title.lowercase() }
    }

    @Transactional(readOnly = true)
    fun view(id: String): DiagramAdminView? {
        val diagram = db.selectFrom(d).where(d.ID.eq(id)).fetchOne() ?: return null
        val kind = DiagramKind.valueOf(diagram.kind)
        return DiagramAdminView(
            id,
            kind,
            DiagramOrigin.valueOf(diagram.origin),
            diagram.archivedAt != null,
            openVersion(id)?.let { versionView(kind, it) },
            publishedVersion(id)?.let { versionView(kind, it) },
        )
    }

    @Transactional(readOnly = true)
    fun published(): List<PublishedDiagram> = publishedWhere(DSL.trueCondition())

    @Transactional(readOnly = true)
    fun published(id: String): PublishedDiagram? = publishedWhere(d.ID.eq(id)).firstOrNull()

    private fun publishedWhere(condition: org.jooq.Condition): List<PublishedDiagram> {
        val rows = db.select(d.ID, d.KIND, v.asterisk()).from(d).join(v)
            .on(v.DIAGRAM_ID.eq(d.ID), v.STATE.eq(QuestionState.PUBLICADO.name))
            .where(d.ARCHIVED_AT.isNull, condition).orderBy(v.TITLE).fetch()
        val concepts = Concepts(db, emptyList())
        return rows.map { row ->
            val version = row.into(v)
            PublishedDiagram(
                id = row[d.ID]!!,
                kind = DiagramKind.valueOf(row[d.KIND]!!),
                title = version.title,
                description = version.description,
                regionId = concepts.chain(version.taxonomyId).lastOrNull(),
                taxonomyId = version.taxonomyId,
                number = version.number,
                publishedAt = version.publishedAt!!,
                body = body(version),
            )
        }
    }

    private data class Inervation(
        val conceptId: String,
        val muscle: String,
        val text: String,
        val regionId: String,
        val refs: List<QuestionRef>,
    )

    private fun inervations(): List<Inervation> {
        val cv = CONTENT_VERSION
        val rows = db.select(CONTENT_ITEM.ID, CONTENT_ITEM.CONCEPT_ID, cv.NUMBER, cv.PAYLOAD).from(CONTENT_ITEM)
            .join(cv).on(cv.ITEM_ID.eq(CONTENT_ITEM.ID), cv.STATE.eq(VersionState.PUBLICADO.name))
            .where(CONTENT_ITEM.KIND.eq(ContentKind.FICHA_ANATOMICA.name), CONTENT_ITEM.ARCHIVED_AT.isNull).fetch()
        val r = CONTENT_REFERENCE
        val refs = db.select(r.ITEM_ID, r.SOURCE_ID, r.PAGE_START, r.PAGE_END).from(r)
            .join(cv).on(cv.ITEM_ID.eq(r.ITEM_ID), cv.NUMBER.eq(r.NUMBER), cv.STATE.eq(VersionState.PUBLICADO.name))
            .where(CONTENT_REFERENCE.FIELD.eq(FIELD)).fetch()
            .groupBy({ it[r.ITEM_ID]!! }) {
                QuestionRef(it[r.SOURCE_ID]!!, it[r.PAGE_START]!!, it[r.PAGE_END]!!)
            }
        val concepts = Concepts(db, rows.mapNotNull { it[CONTENT_ITEM.CONCEPT_ID] })
        return rows.mapNotNull { row ->
            val conceptId = row[CONTENT_ITEM.CONCEPT_ID] ?: return@mapNotNull null
            val fields: Map<String, String> = json.readValue(row[cv.PAYLOAD]!!)
            val text = fields[FIELD]?.trim().orEmpty()
            val sources = refs[row[CONTENT_ITEM.ID]!!].orEmpty()
            val region = concepts.chain(concepts.place(conceptId)).lastOrNull()
            if (text.isEmpty() || sources.isEmpty() || region == null) return@mapNotNull null
            Inervation(conceptId, concepts.name(conceptId).text, text, region, sources)
        }.sortedBy { it.muscle.lowercase() }
    }

    /** Nervo é o texto da ficha, agrupado só quando é o mesmo texto (sem acento nem caixa). */
    private fun mapOf(fichas: List<Inervation>): DiagramBody {
        val nerves = fichas.groupBy { QuestionText.normalize(it.text) }.values.sortedBy { it.first().text.lowercase() }
        val nodes = mutableListOf(MapNode("raiz", "Inervação", NodeGroup.CONCEITO))
        val edges = mutableListOf<MapEdge>()
        nerves.forEachIndexed { i, group ->
            val nerve = "nervo-${i + 1}"
            nodes += MapNode(nerve, group.first().text, NodeGroup.NERVO)
            edges += MapEdge("e-$nerve", "raiz", nerve, "nervo citado nas fichas", tree = true)
            group.forEach { muscle ->
                val node = "musculo-${muscle.conceptId}"
                nodes += MapNode(node, muscle.muscle, NodeGroup.ESTRUTURA, conceptId = muscle.conceptId)
                edges += MapEdge("e-$node", nerve, node, "inerva", tree = true, refs = muscle.refs.distinct())
            }
        }
        return DiagramBody(root = "raiz", nodes = nodes, edges = edges)
    }

    /** Corta o que passa do limite e recusa tema ou fonte que não existe. */
    private fun checked(kind: DiagramKind, draft: DiagramDraft): DiagramDraft {
        if (draft.taxonomyId != null && !db.fetchExists(TAXONOMY_NODE, TAXONOMY_NODE.ID.eq(draft.taxonomyId))) {
            throw RuleException("TEMA_NAO_ENCONTRADO", "Este tema não existe.")
        }
        val body = DiagramRules.clean(kind, draft.body)
        DiagramRules.refs(body).distinct().forEach(editorial::checkReference)
        val description = draft.description?.trim()?.take(MAX_DESCRIPTION)?.ifEmpty { null }
        return draft.copy(title = title(draft.title), description = description, body = body)
    }

    private fun insertManual(id: String, kind: DiagramKind, draft: DiagramDraft, actorId: String?) {
        db.insertInto(d).set(d.ID, id).set(d.KIND, kind.name).set(d.ORIGIN, DiagramOrigin.MANUAL.name)
            .set(d.CREATED_AT, now()).set(d.CREATED_BY, actorId).execute()
        insertVersion(id, 1, draft, actorId)
    }

    private fun insertVersion(id: String, number: Int, draft: DiagramDraft, actorId: String?) {
        db.insertInto(v).set(v.DIAGRAM_ID, id).set(v.NUMBER, number).set(v.STATE, QuestionState.RASCUNHO.name)
            .set(v.TITLE, draft.title).set(v.DESCRIPTION, draft.description).set(v.TAXONOMY_ID, draft.taxonomyId)
            .set(v.PAYLOAD, json.writeValueAsString(draft.body)).set(v.AUTHOR_ID, actorId)
            .set(v.CREATED_AT, now()).set(v.UPDATED_AT, now()).execute()
    }

    private fun versionView(kind: DiagramKind, record: DiagramVersionRecord): DiagramVersionView {
        val body = body(record)
        return DiagramVersionView(
            record.number,
            QuestionState.valueOf(
                record.state,
            ),
            record.title, record.description, record.taxonomyId, body,
            record.updatedAt, record.publishedAt,
            if (record.state == QuestionState.RASCUNHO.name) DiagramRules.problems(kind, body) else emptyList(),
        )
    }

    private fun draftOf(record: DiagramVersionRecord) =
        DiagramDraft(record.title, record.description, record.taxonomyId, body(record))

    private fun body(record: DiagramVersionRecord): DiagramBody = json.readValue(record.payload)

    private fun openVersion(id: String) =
        db.selectFrom(v).where(v.DIAGRAM_ID.eq(id), v.STATE.eq(QuestionState.RASCUNHO.name)).fetchOne()

    private fun publishedVersion(id: String) =
        db.selectFrom(v).where(v.DIAGRAM_ID.eq(id), v.STATE.eq(QuestionState.PUBLICADO.name)).fetchOne()

    private fun latest(id: String): Int =
        db.select(DSL.max(v.NUMBER)).from(v).where(v.DIAGRAM_ID.eq(id)).fetchOne()?.value1() ?: 0

    private fun require(id: String) = db.selectFrom(d).where(d.ID.eq(id)).fetchOne()
        ?: throw NotFoundException("DIAGRAMA_NAO_ENCONTRADO", "Este mapa ou linha do tempo não existe.")

    private fun title(title: String): String {
        val clean = title.trim().take(MAX_TITLE)
        if (clean.isEmpty()) throw RuleException("TITULO_VAZIO", "Dê um título.")
        return clean
    }

    private fun now() = clock.instant().toDb()

    private companion object {
        const val FIELD = "inervacao"
        const val MAX_TITLE = 200
        const val MAX_DESCRIPTION = 2_000
        const val DESCRIPTION =
            "Gerado das fichas publicadas: cada nervo é o texto da ficha, e cada ligação cita a página da ficha do músculo."
    }
}
