package br.com.fisiovision.content.clinical

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.ClinicalExtras
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.EducationalNotice
import br.com.fisiovision.content.LinkedContent
import br.com.fisiovision.content.LinkedStructure
import br.com.fisiovision.content.PublishedClinical
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.ReviewMethod
import br.com.fisiovision.content.ReviewSeal
import br.com.fisiovision.content.VideoState
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.content.questions.Concepts
import br.com.fisiovision.content.questions.QuestionState
import br.com.fisiovision.content.questions.checkReference
import br.com.fisiovision.platform.persistence.schema.tables.records.ClinicalReviewRecord
import br.com.fisiovision.platform.persistence.schema.tables.records.ClinicalVersionRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.CLINICAL_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CLINICAL_REVIEW
import br.com.fisiovision.platform.persistence.schema.tables.references.CLINICAL_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.DIAGRAM
import br.com.fisiovision.platform.persistence.schema.tables.references.DIAGRAM_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Table
import org.jooq.TableField
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.LocalTime
import java.time.ZoneOffset
import java.util.UUID

/**
 * Casos clínicos e protocolos do dono. Mesmo ciclo do mapa (rascunho, publicação, versão nova), com um passo a
 * mais: a revisão registrada, de uma pessoa ou da IA (ADR-0017). Ela lista as páginas conferidas, cai quando o
 * rascunho muda, e sem ela o próprio banco recusa a publicação (ADR-0012).
 */
@Service
@Transactional
class ClinicalService(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val editorial: EditorialStore,
    private val audit: AuditLog,
    private val clock: Clock,
) : ClinicalShelf {
    private val i = CLINICAL_ITEM
    private val v = CLINICAL_VERSION
    private val r = CLINICAL_REVIEW

    fun create(kind: ClinicalKind, title: String, actorId: String): ClinicalAdminView {
        val id = UUID.randomUUID().toString()
        db.insertInto(i).set(i.ID, id).set(i.KIND, kind.name).set(i.CREATED_AT, now()).set(i.CREATED_BY, actorId)
            .execute()
        val body = ClinicalRules.clean(kind, ClinicalBody())
        insertVersion(id, 1, ClinicalDraft(title(title), null, null, null, body), actorId)
        audit.record(AuditAction.CLINICO_CRIADO, actorId, id, detail = kind.name)
        return view(id)!!
    }

    /**
     * Rascunho que vem com o app, em `content/casos` ou `content/protocolos`. Entra uma vez: depois pertence ao
     * dono, que edita, publica ou joga fora. Item sem autor é o que veio daqui. [aiReviewed] é o dia em que a IA
     * comparou este texto com as fontes: a revisão entra junto, e publicar continua com o dono (ADR-0017).
     */
    fun importDraft(id: String, kind: ClinicalKind, draft: ClinicalDraft, aiReviewed: LocalDate? = null): Boolean {
        if (db.fetchExists(i, i.ID.eq(id))) return false
        val clean = shipped(id, kind, draft)
        db.insertInto(i).set(i.ID, id).set(i.KIND, kind.name).set(i.CREATED_AT, now()).execute()
        insertVersion(id, 1, clean, actorId = null)
        audit.record(AuditAction.CLINICO_CRIADO, actorId = null, targetId = id, detail = "${kind.name}, veio com o app")
        aiReviewed?.let { recordAiReview(id, 1, clean.body, it) }
        return true
    }

    /**
     * O arquivo mudou numa versão nova do app. Troca só o rascunho que veio daqui e em que ninguém mexeu: o que o
     * dono editou, conferiu ou publicou fica como está.
     */
    fun refreshDraft(id: String, kind: ClinicalKind, draft: ClinicalDraft, aiReviewed: LocalDate?): Boolean {
        val open = openVersion(id) ?: return false
        val review = reviewOf(id, open.number)
        if (!untouched(id, open) || review?.method == ReviewMethod.PESSOA.name) return false
        val clean = shipped(id, kind, draft)
        val same = clean == with(open) { ClinicalDraft(title, summary, objective, taxonomyId, body(this)) }
        if (same && (aiReviewed == null || review != null)) return false
        if (!same) {
            // As duas horas ficam iguais: para o app, o rascunho continua sem edição de ninguém.
            val at = now()
            db.update(v).set(v.TITLE, clean.title).set(v.SUMMARY, clean.summary).set(v.OBJECTIVE, clean.objective)
                .set(v.TAXONOMY_ID, clean.taxonomyId).set(v.PAYLOAD, json.writeValueAsString(clean.body))
                .set(v.CREATED_AT, at).set(v.UPDATED_AT, at)
                .where(v.ITEM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
            audit.record(AuditAction.CLINICO_EDITADO, actorId = null, targetId = id, detail = "arquivo novo do app")
        }
        aiReviewed?.let { recordAiReview(id, open.number, clean.body, it) }
        return true
    }

    private fun shipped(id: String, kind: ClinicalKind, draft: ClinicalDraft): ClinicalDraft {
        val body = ClinicalRules.clean(kind, draft.body)
        checkLinks(id, draft.taxonomyId, body)
        ClinicalRules.refs(body).distinct().forEach(editorial::checkReference)
        return ClinicalDraft(title(draft.title), note(draft.summary), note(draft.objective), draft.taxonomyId, body)
    }

    private fun untouched(id: String, open: ClinicalVersionRecord): Boolean {
        val lived = Duration.between(Instant.parse(open.createdAt), Instant.parse(open.updatedAt))
        return require(id).createdBy == null && open.authorId == null && lived < Duration.ofSeconds(1)
    }

    /** Texto incompleto fica sem revisão, como na tela. O caso que vem com o app é sempre fictício ou publicado. */
    private fun recordAiReview(id: String, number: Int, body: ClinicalBody, day: LocalDate) {
        if (ClinicalRules.problems(body).isNotEmpty()) return
        val at = day.atTime(LocalTime.NOON).toInstant(ZoneOffset.UTC).toDb()
        val sources = sources(ClinicalRules.refs(body).distinct())
        insertReview(ClinicalReviewRecord(id, number, AI, at, json.writeValueAsString(sources), 1, null, "IA"))
        audit.record(AuditAction.CLINICO_REVISADO, null, id, detail = "versão $number, IA, ${sources.size} páginas")
    }

    fun edit(id: String, draft: ClinicalDraft, actorId: String): ClinicalAdminView {
        val kind = ClinicalKind.valueOf(require(id).kind)
        val open = openVersion(id)
            ?: throw RuleException("ESTADO_ERRADO", "Só rascunho pode ser editado. Comece uma versão nova.")
        val body = ClinicalRules.clean(kind, draft.body)
        checkLinks(id, draft.taxonomyId, body)
        ClinicalRules.refs(body).distinct().forEach(editorial::checkReference)
        // Rascunho que veio com o app passa a ter autor: daí em diante, arquivo novo não passa por cima dele.
        db.update(v).set(v.TITLE, title(draft.title)).set(v.SUMMARY, note(draft.summary))
            .set(v.AUTHOR_ID, DSL.coalesce(v.AUTHOR_ID, actorId))
            .set(v.OBJECTIVE, note(draft.objective)).set(v.TAXONOMY_ID, draft.taxonomyId)
            .set(v.PAYLOAD, json.writeValueAsString(body)).set(v.UPDATED_AT, now())
            .where(v.ITEM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        audit.record(AuditAction.CLINICO_EDITADO, actorId, id)
        return view(id)!!
    }

    /** Registra quem conferiu, quando e com quais páginas. Só vale se toda página citada foi conferida. */
    fun review(id: String, declaration: ReviewDeclaration, actorId: String): ClinicalAdminView {
        val kind = ClinicalKind.valueOf(require(id).kind)
        val open = openVersion(id) ?: throw RuleException("ESTADO_ERRADO", "Não há rascunho para revisar.")
        val body = body(open)
        requireComplete(body)
        val cited = ClinicalRules.refs(body).distinct()
        val missing = cited - declaration.checked.toSet()
        if (missing.isNotEmpty()) {
            val pages = if (missing.size == 1) "1 página citada" else "${missing.size} páginas citadas"
            throw RuleException("CONFERENCIA_INCOMPLETA", "Falta conferir $pages.")
        }
        if (kind == ClinicalKind.CASO && !declaration.noRealPerson) {
            throw RuleException("PACIENTE_REAL", "Confirme que o caso não identifica uma pessoa real.")
        }
        val sources = sources(cited)
        val noRealPerson = if (declaration.noRealPerson) 1 else 0
        insertReview(
            ClinicalReviewRecord(
                id,
                open.number,
                actorId,
                now(),
                json.writeValueAsString(sources),
                noRealPerson,
                note(declaration.note),
                ReviewMethod.PESSOA.name,
            ),
        )
        audit.record(
            AuditAction.CLINICO_REVISADO,
            actorId,
            id,
            detail = "versão ${open.number}, ${sources.size} páginas",
        )
        return view(id)!!
    }

    private fun sources(cited: List<QuestionRef>): List<CardSource> {
        val titles = db.select(SOURCE.ID, SOURCE.TITLE).from(SOURCE)
            .where(SOURCE.ID.`in`(cited.map { it.sourceId }.toSet()))
            .fetch().associate { it.value1()!! to it.value2()!! }
        return cited.map { CardSource(it.sourceId, titles.getValue(it.sourceId), it.pageStart, it.pageEnd) }
    }

    /** Uma revisão por versão: a nova toma o lugar da anterior. */
    private fun insertReview(review: ClinicalReviewRecord) {
        db.deleteFrom(r).where(r.ITEM_ID.eq(review.itemId), r.NUMBER.eq(review.number)).execute()
        db.insertInto(r).set(review).execute()
    }

    fun publish(id: String, actorId: String): ClinicalAdminView {
        require(id)
        val open = openVersion(id) ?: throw RuleException("ESTADO_ERRADO", "Não há rascunho para publicar.")
        requireComplete(body(open))
        if (reviewOf(id, open.number) == null) {
            throw RuleException("SEM_REVISAO", "Registre a revisão desta versão antes de publicar.")
        }
        db.update(v).set(v.STATE, QuestionState.ARQUIVADO.name).set(v.UPDATED_AT, now())
            .where(v.ITEM_ID.eq(id), v.STATE.eq(QuestionState.PUBLICADO.name)).execute()
        db.update(v).set(v.STATE, QuestionState.PUBLICADO.name).set(v.PUBLISHED_AT, now()).set(v.PUBLISHED_BY, actorId)
            .set(v.UPDATED_AT, now()).where(v.ITEM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        db.update(i).set(i.PUBLISHED_VERSION, open.number).setNull(i.ARCHIVED_AT).where(i.ID.eq(id)).execute()
        audit.record(AuditAction.CLINICO_PUBLICADO, actorId, id, detail = "versão ${open.number}")
        return view(id)!!
    }

    /** Versão nova a partir da publicada, que continua no ar até a nova ser revisada e publicada. */
    fun startRevision(id: String, actorId: String): ClinicalAdminView {
        require(id)
        if (openVersion(id) != null) throw RuleException("JA_EM_TRABALHO", "Já há um rascunho.")
        val published = version(id, QuestionState.PUBLICADO)
            ?: throw RuleException("NADA_PUBLICADO", "Não há versão publicada para mudar.")
        val latest = db.select(DSL.max(v.NUMBER)).from(v).where(v.ITEM_ID.eq(id)).fetchOne()?.value1() ?: 0
        val draft = with(published) { ClinicalDraft(title, summary, objective, taxonomyId, body(this)) }
        insertVersion(id, latest + 1, draft, actorId)
        audit.record(AuditAction.CLINICO_CRIADO, actorId, id, detail = "nova versão")
        return view(id)!!
    }

    fun discard(id: String, actorId: String) {
        val item = require(id)
        val open = openVersion(id) ?: throw RuleException("ESTADO_ERRADO", "Não há rascunho para descartar.")
        db.deleteFrom(v).where(v.ITEM_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        // O que veio com o app deixa o registro vazio: sem ele, o rascunho voltaria ao reiniciar.
        if (item.createdBy != null && !db.fetchExists(v, v.ITEM_ID.eq(id))) {
            db.deleteFrom(i).where(i.ID.eq(id)).execute()
        }
        audit.record(AuditAction.CLINICO_EDITADO, actorId, id, detail = "rascunho descartado")
    }

    /** Sai do ar. Percurso já começado continua legível para quem o fez. */
    fun archive(id: String, actorId: String) {
        if (require(id).publishedVersion == null) throw RuleException("NADA_PUBLICADO", "Não há versão publicada.")
        db.update(i).set(i.ARCHIVED_AT, now()).where(i.ID.eq(id)).execute()
        audit.record(AuditAction.CLINICO_ARQUIVADO, actorId, id)
    }

    fun restore(id: String, actorId: String) {
        require(id)
        db.update(i).setNull(i.ARCHIVED_AT).where(i.ID.eq(id)).execute()
        audit.record(AuditAction.CLINICO_PUBLICADO, actorId, id, detail = "volta ao ar")
    }

    @Transactional(readOnly = true)
    fun list(kind: ClinicalKind): List<ClinicalSummary> {
        val rows = db.select(
            i.ID, i.PUBLISHED_VERSION, i.ARCHIVED_AT, v.NUMBER, v.STATE, v.TITLE, v.PAYLOAD, v.UPDATED_AT,
            r.REVIEWED_AT,
        ).from(i)
            .join(v).on(v.ITEM_ID.eq(i.ID), v.STATE.`in`(QuestionState.RASCUNHO.name, QuestionState.PUBLICADO.name))
            .leftJoin(r).on(r.ITEM_ID.eq(v.ITEM_ID), r.NUMBER.eq(v.NUMBER))
            .where(i.KIND.eq(kind.name)).fetch()
        return rows.groupBy { it[i.ID]!! }.map { (id, versions) ->
            val row = versions.firstOrNull { it[v.STATE] == QuestionState.RASCUNHO.name } ?: versions.first()
            val draft = row[v.STATE] == QuestionState.RASCUNHO.name
            val archived = row[i.ARCHIVED_AT] != null
            ClinicalSummary(
                id = id,
                kind = kind,
                title = row[v.TITLE]!!,
                state = if (archived) QuestionState.ARQUIVADO else QuestionState.valueOf(row[v.STATE]!!),
                number = row[v.NUMBER]!!,
                publishedNumber = row[i.PUBLISHED_VERSION],
                archived = archived,
                ready = draft && ClinicalRules.problems(json.readValue(row[v.PAYLOAD]!!)).isEmpty(),
                reviewed = draft && row[r.REVIEWED_AT] != null,
                updatedAt = row[v.UPDATED_AT]!!,
            )
        }.sortedBy { it.title.lowercase() }
    }

    @Transactional(readOnly = true)
    fun view(id: String): ClinicalAdminView? {
        val item = db.selectFrom(i).where(i.ID.eq(id)).fetchOne() ?: return null
        val kind = ClinicalKind.valueOf(item.kind)
        return ClinicalAdminView(
            id = id,
            kind = kind,
            notice = EducationalNotice.of(kind),
            archived = item.archivedAt != null,
            open = openVersion(id)?.let(::versionView),
            published = version(id, QuestionState.PUBLICADO)?.let(::versionView),
            reviews = db.selectFrom(r).where(r.ITEM_ID.eq(id)).orderBy(r.NUMBER.desc()).fetch(::reviewView),
        )
    }

    @Transactional(readOnly = true)
    override fun published(kind: ClinicalKind): List<PublishedClinical> = publishedWhere(onAir(kind))

    @Transactional(readOnly = true)
    override fun published(kind: ClinicalKind, id: String): PublishedClinical? =
        publishedWhere(onAir(kind).and(i.ID.eq(id))).firstOrNull()

    @Transactional(readOnly = true)
    override fun version(id: String, number: Int): PublishedClinical? =
        publishedWhere(i.ID.eq(id).and(v.NUMBER.eq(number)).and(v.PUBLISHED_AT.isNotNull)).firstOrNull()

    @Transactional(readOnly = true)
    override fun extras(item: PublishedClinical): ClinicalExtras {
        val body = ClinicalBody(item.case, item.protocol, item.links)
        val conceptIds = ClinicalRules.conceptIds(body)
        val concepts = Concepts(db, conceptIds)
        val fichas = db.select(CONTENT_ITEM.CONCEPT_ID).from(CONTENT_ITEM)
            .where(CONTENT_ITEM.CONCEPT_ID.`in`(conceptIds), CONTENT_ITEM.PUBLISHED_VERSION.isNotNull)
            .and(CONTENT_ITEM.ARCHIVED_AT.isNull).fetchSet(CONTENT_ITEM.CONCEPT_ID)
        val questions = db.select(QUESTION.ID).from(QUESTION)
            .where(QUESTION.ID.`in`(item.links.questionIds), QUESTION.PUBLISHED_VERSION.isNotNull)
            .and(QUESTION.ARCHIVED_AT.isNull).fetchSet(QUESTION.ID)
        val linked = linkedItems(item.links.itemIds)
        return ClinicalExtras(
            structures = conceptIds.filter(concepts::exists).map {
                LinkedStructure(it, concepts.name(it), it in fichas)
            },
            videos = db.select(VIDEO.ID, VIDEO.TITLE).from(VIDEO)
                .where(VIDEO.ID.`in`(ClinicalRules.videoIds(body)), VIDEO.STATE.eq(VideoState.PUBLICADO.name))
                .fetch { LinkedContent(it.value1()!!, it.value2()!!) },
            questionIds = item.links.questionIds.filter { it in questions },
            diagrams = db.select(DIAGRAM.ID, DIAGRAM_VERSION.TITLE).from(DIAGRAM).join(DIAGRAM_VERSION)
                .on(
                    DIAGRAM_VERSION.DIAGRAM_ID.eq(DIAGRAM.ID),
                    DIAGRAM_VERSION.STATE.eq(QuestionState.PUBLICADO.name),
                ).where(DIAGRAM.ID.`in`(item.links.diagramIds), DIAGRAM.ARCHIVED_AT.isNull)
                .orderBy(DIAGRAM_VERSION.TITLE).fetch { LinkedContent(it.value1()!!, it.value2()!!) },
            cases = linked[ClinicalKind.CASO].orEmpty(),
            protocols = linked[ClinicalKind.PROTOCOLO].orEmpty(),
        )
    }

    private fun linkedItems(ids: List<String>): Map<ClinicalKind, List<LinkedContent>> =
        db.select(i.KIND, i.ID, v.TITLE).from(i)
            .join(v).on(v.ITEM_ID.eq(i.ID), v.STATE.eq(QuestionState.PUBLICADO.name))
            .where(i.ID.`in`(ids), i.ARCHIVED_AT.isNull).orderBy(v.TITLE).fetch()
            .groupBy({ ClinicalKind.valueOf(it[i.KIND]!!) }) { LinkedContent(it[i.ID]!!, it[v.TITLE]!!) }

    private fun onAir(kind: ClinicalKind): Condition =
        i.KIND.eq(kind.name).and(i.ARCHIVED_AT.isNull).and(v.STATE.eq(QuestionState.PUBLICADO.name))

    private fun publishedWhere(condition: Condition): List<PublishedClinical> {
        val rows = db.select(i.KIND, r.METHOD, r.REVIEWED_AT, r.SOURCES, v.asterisk()).from(i)
            .join(v).on(v.ITEM_ID.eq(i.ID))
            .join(r).on(r.ITEM_ID.eq(v.ITEM_ID), r.NUMBER.eq(v.NUMBER))
            .where(condition).orderBy(v.TITLE).fetch()
        val concepts = Concepts(db, emptyList())
        return rows.map { row ->
            val version = row.into(v)
            val body = body(version)
            PublishedClinical(
                id = version.itemId,
                kind = ClinicalKind.valueOf(row[i.KIND]!!),
                number = version.number,
                title = version.title,
                summary = version.summary,
                objective = version.objective,
                regionId = concepts.chain(version.taxonomyId).lastOrNull(),
                case = body.case,
                protocol = body.protocol,
                links = body.links,
                publishedAt = version.publishedAt!!,
                review = ReviewSeal(
                    ReviewMethod.valueOf(row[r.METHOD]!!),
                    row[r.REVIEWED_AT]!!,
                    json.readValue(row[r.SOURCES]!!),
                ),
            )
        }
    }

    private fun checkLinks(id: String, taxonomyId: String?, body: ClinicalBody) {
        val conceptIds = ClinicalRules.conceptIds(body)
        val concepts = Concepts(db, conceptIds)
        if (taxonomyId != null && !concepts.taxonomyExists(taxonomyId)) {
            throw RuleException("TEMA_NAO_ENCONTRADO", "Este tema não existe.")
        }
        if (conceptIds.any { !concepts.exists(it) }) {
            throw RuleException("ESTRUTURA_NAO_ENCONTRADA", "Uma das estruturas não existe no catálogo.")
        }
        body.protocol?.guidelineId?.let {
            if (!editorial.sourceExists(
                    it,
                )
            ) {
                throw RuleException("FONTE_DESCONHECIDA", "A fonte $it não está no acervo.")
            }
        }
        val links = body.links
        if (id in links.itemIds) throw RuleException("VINCULO_INVALIDO", "Um item não se liga a ele mesmo.")
        requireAll(VIDEO, VIDEO.ID, ClinicalRules.videoIds(body), "vídeo")
        requireAll(QUESTION, QUESTION.ID, links.questionIds, "questão")
        requireAll(DIAGRAM, DIAGRAM.ID, links.diagramIds, "mapa")
        requireAll(i, i.ID, links.itemIds, "caso ou protocolo")
    }

    private fun requireAll(table: Table<*>, key: TableField<*, String?>, ids: List<String>, name: String) {
        if (ids.isNotEmpty() && db.fetchCount(table, key.`in`(ids)) < ids.size) {
            throw RuleException("VINCULO_INVALIDO", "Um vínculo aponta para $name que não existe mais.")
        }
    }

    private fun requireComplete(body: ClinicalBody) = ClinicalRules.problems(body).firstOrNull()?.let {
        throw RuleException("CLINICO_INCOMPLETO", it)
    }

    private fun insertVersion(id: String, number: Int, draft: ClinicalDraft, actorId: String?) {
        val at = now()
        db.insertInto(v).set(v.ITEM_ID, id).set(v.NUMBER, number).set(v.STATE, QuestionState.RASCUNHO.name)
            .set(v.TITLE, draft.title).set(v.SUMMARY, draft.summary).set(v.OBJECTIVE, draft.objective)
            .set(v.TAXONOMY_ID, draft.taxonomyId).set(v.PAYLOAD, json.writeValueAsString(draft.body))
            .set(v.AUTHOR_ID, actorId).set(v.CREATED_AT, at).set(v.UPDATED_AT, at).execute()
    }

    private fun versionView(record: ClinicalVersionRecord): ClinicalVersionView {
        val body = body(record)
        val draft = record.state == QuestionState.RASCUNHO.name
        return ClinicalVersionView(
            number = record.number,
            state = QuestionState.valueOf(record.state),
            title = record.title,
            summary = record.summary,
            objective = record.objective,
            taxonomyId = record.taxonomyId,
            body = body,
            updatedAt = record.updatedAt,
            publishedAt = record.publishedAt,
            problems = if (draft) ClinicalRules.problems(body) else emptyList(),
            citations = ClinicalRules.citations(body),
            review = reviewOf(record.itemId, record.number)?.let(::reviewView),
        )
    }

    private fun reviewView(record: ClinicalReviewRecord) = ReviewRecord(
        record.number,
        ReviewMethod.valueOf(record.method!!),
        if (record.method == ReviewMethod.IA.name) AI_NAME else editorial.userName(record.reviewerId),
        record.reviewedAt,
        json.readValue<List<CardSource>>(record.sources),
        record.noRealPerson == 1,
        record.note,
    )

    private fun reviewOf(id: String, number: Int) =
        db.selectFrom(r).where(r.ITEM_ID.eq(id), r.NUMBER.eq(number)).fetchOne()

    private fun body(record: ClinicalVersionRecord): ClinicalBody = json.readValue(record.payload)

    private fun openVersion(id: String) = version(id, QuestionState.RASCUNHO)

    private fun version(id: String, state: QuestionState) =
        db.selectFrom(v).where(v.ITEM_ID.eq(id), v.STATE.eq(state.name)).fetchOne()

    private fun require(id: String) = db.selectFrom(i).where(i.ID.eq(id)).fetchOne()
        ?: throw NotFoundException("CLINICO_NAO_ENCONTRADO", "Este caso ou protocolo não existe.")

    private fun title(title: String): String {
        val clean = title.trim().take(ClinicalRules.MAX_TITLE)
        if (clean.isEmpty()) throw RuleException("TITULO_VAZIO", "Dê um título.")
        return clean
    }

    private fun note(text: String?) = text?.trim()?.take(MAX_NOTE)?.ifEmpty { null }

    private fun now() = clock.instant().toDb()

    private companion object {
        const val MAX_NOTE = 1_000
        const val AI = "ia"
        const val AI_NAME = "Inteligência artificial"
    }
}
