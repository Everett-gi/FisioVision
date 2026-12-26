package br.com.fisiovision.content.questions

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.BankQuestion
import br.com.fisiovision.content.CardField
import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.Choice
import br.com.fisiovision.content.Difficulty
import br.com.fisiovision.content.QuestionBank
import br.com.fisiovision.content.QuestionBody
import br.com.fisiovision.content.QuestionFilter
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.content.QuizPlan
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.content.editorial.FichaType
import br.com.fisiovision.content.editorial.VersionState
import br.com.fisiovision.platform.persistence.schema.tables.records.QuestionVersionRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ATTEMPT_QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ_QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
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

/**
 * Banco de questões. A questão segue a regra da ficha: rascunho até o dono conferir e publicar, fonte e
 * página obrigatórias, versão publicada nunca muda. As geradas da ficha usam só texto publicado e citado:
 * a certa é o campo da estrutura, as erradas são o mesmo campo de outras estruturas.
 */
@Service
@Transactional
class QuestionService(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val editorial: EditorialStore,
    private val audit: AuditLog,
    private val clock: Clock,
) : QuestionBank {
    private val q = QUESTION
    private val v = QUESTION_VERSION
    private val r = QUESTION_REFERENCE

    fun create(type: QuestionType, conceptId: String?, actorId: String): QuestionAdminView {
        if (conceptId != null && !Concepts(db, listOf(conceptId)).exists(conceptId)) {
            throw NotFoundException("ESTRUTURA_NAO_ENCONTRADA", "Esta estrutura não existe no catálogo.")
        }
        val id = UUID.randomUUID().toString()
        db.insertInto(q).set(q.ID, id).set(q.ORIGIN, QuestionOrigin.MANUAL.name).set(q.CREATED_AT, now())
            .set(q.CREATED_BY, actorId).execute()
        insertVersion(id, 1, type, StoredQuestion(QuestionBody("")), conceptId, null, null, emptyList(), actorId)
        audit.record(AuditAction.QUESTAO_CRIADA, actorId, id)
        return view(id)!!
    }

    /** Questão que vem com o app, sem autor: entra como rascunho, para o dono conferir. */
    fun importDraft(id: String, draft: QuestionDraft) {
        checkPlace(draft.conceptId, draft.taxonomyId)
        draft.references.forEach(editorial::checkReference)
        db.insertInto(q).set(q.ID, id).set(q.ORIGIN, QuestionOrigin.MANUAL.name).set(q.CREATED_AT, now()).execute()
        insertVersion(
            id, 1, draft.type, StoredQuestion(QuestionRules.clean(draft.type, draft.body)), draft.conceptId,
            draft.taxonomyId, draft.difficulty, draft.references, actorId = null,
        )
        audit.record(AuditAction.QUESTAO_CRIADA, actorId = null, targetId = id, detail = "veio com o app")
    }

    fun edit(id: String, draft: QuestionDraft, actorId: String): QuestionAdminView {
        val open = openVersion(require(id).id)
            ?: throw RuleException("ESTADO_ERRADO", "Só rascunho pode ser editado. Comece uma versão nova.")
        checkPlace(draft.conceptId, draft.taxonomyId)
        draft.references.forEach(editorial::checkReference)
        val before = stored(open)
        val body = QuestionRules.clean(draft.type, draft.body)
        // Editar o texto de uma questão gerada a desliga da ficha: a mudança da ficha não sobrescreve o dono.
        val basis = if (body == before.body && draft.type.name == open.type) before.basis else emptyList()
        db.update(v).set(v.TYPE, draft.type.name).set(v.PAYLOAD, json.writeValueAsString(StoredQuestion(body, basis)))
            .set(v.CONCEPT_ID, draft.conceptId).set(v.TAXONOMY_ID, draft.taxonomyId)
            .set(v.DIFFICULTY, draft.difficulty?.name).set(v.UPDATED_AT, now())
            .where(v.QUESTION_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        writeReferences(id, open.number, draft.references.distinct())
        audit.record(AuditAction.QUESTAO_EDITADA, actorId, id)
        return view(id)!!
    }

    /** Publicar é a conferência do dono. Vale para várias de uma vez: ou todas vão ao ar, ou nenhuma. */
    fun publish(ids: Collection<String>, actorId: String): Int {
        if (ids.isEmpty()) throw RuleException("NADA_ESCOLHIDO", "Escolha pelo menos uma questão.")
        val drafts = ids.distinct().mapNotNull { id ->
            val question = require(id)
            val open = openVersion(id) ?: run {
                if (question.publishedVersion != null && question.archivedAt == null) return@mapNotNull null
                throw RuleException("ESTADO_ERRADO", "Uma das questões não tem rascunho para publicar.")
            }
            val body = stored(open).body
            val problems = QuestionRules.problems(QuestionType.valueOf(open.type), body, references(id, open.number))
            if (problems.isNotEmpty()) {
                throw RuleException("QUESTAO_INCOMPLETA", "${short(body.stem)}: ${problems.first()}")
            }
            open
        }
        drafts.forEach { open ->
            val id = open.questionId
            db.update(v).set(v.STATE, QuestionState.ARQUIVADO.name).set(v.UPDATED_AT, now())
                .where(v.QUESTION_ID.eq(id), v.STATE.eq(QuestionState.PUBLICADO.name)).execute()
            db.update(v).set(v.STATE, QuestionState.PUBLICADO.name).set(v.PUBLISHED_AT, now())
                .set(v.PUBLISHED_BY, actorId).set(v.UPDATED_AT, now())
                .where(v.QUESTION_ID.eq(id), v.NUMBER.eq(open.number)).execute()
            db.update(
                q,
            ).set(q.PUBLISHED_VERSION, open.number).set(q.ARCHIVED_AT, null as String?).where(q.ID.eq(id)).execute()
            audit.record(AuditAction.QUESTAO_PUBLICADA, actorId, id, detail = "versão ${open.number}")
        }
        return drafts.size
    }

    /** Versão nova a partir da publicada, que continua no ar até a nova ser publicada. */
    fun startRevision(id: String, actorId: String): QuestionAdminView {
        require(id)
        if (openVersion(id) != null) throw RuleException("JA_EM_TRABALHO", "Esta questão já tem um rascunho.")
        val published =
            publishedVersion(id) ?: throw RuleException("NADA_PUBLICADO", "Não há versão publicada para revisar.")
        insertVersion(
            id, latestNumber(id) + 1, QuestionType.valueOf(published.type), stored(published), published.conceptId,
            published.taxonomyId,
            published.difficulty?.let(
                Difficulty::valueOf,
            ),
            references(id, published.number), actorId,
        )
        audit.record(AuditAction.QUESTAO_CRIADA, actorId, id, detail = "nova versão")
        return view(id)!!
    }

    fun discard(id: String, actorId: String) {
        require(id)
        val open = openVersion(id) ?: throw RuleException("ESTADO_ERRADO", "Não há rascunho para descartar.")
        db.deleteFrom(v).where(v.QUESTION_ID.eq(id), v.NUMBER.eq(open.number)).execute()
        if (!db.fetchExists(v, v.QUESTION_ID.eq(id))) {
            // Nunca foi ao ar: some também dos simulados que a listavam.
            db.deleteFrom(QUIZ_QUESTION).where(QUIZ_QUESTION.QUESTION_ID.eq(id)).execute()
            db.deleteFrom(q).where(q.ID.eq(id)).execute()
        }
        audit.record(AuditAction.QUESTAO_DESCARTADA, actorId, id)
    }

    /** Sai do banco para tentativas novas. Tentativa já começada continua mostrando a versão que usou. */
    fun archive(id: String, actorId: String) {
        val question = require(id)
        if (question.publishedVersion ==
            null
        ) {
            throw RuleException("NADA_PUBLICADO", "Não há versão publicada para arquivar.")
        }
        if (question.archivedAt != null) return
        db.update(q).set(q.ARCHIVED_AT, now()).where(q.ID.eq(id)).execute()
        audit.record(AuditAction.QUESTAO_ARQUIVADA, actorId, id)
    }

    fun restore(id: String, actorId: String) {
        val question = require(id)
        if (question.archivedAt == null) return
        db.update(q).set(q.ARCHIVED_AT, null as String?).where(q.ID.eq(id)).execute()
        audit.record(AuditAction.QUESTAO_PUBLICADA, actorId, id, detail = "volta ao ar")
    }

    @Transactional(readOnly = true)
    fun list(state: QuestionState?): List<QuestionSummary> {
        val rows = db.select(
            q.ID, q.ORIGIN, q.CONCEPT_ID, q.PUBLISHED_VERSION, q.ARCHIVED_AT, v.NUMBER, v.STATE, v.TYPE, v.PAYLOAD,
            v.CONCEPT_ID, v.UPDATED_AT,
        ).from(
            q,
        ).join(v).on(v.QUESTION_ID.eq(q.ID), v.STATE.`in`(QuestionState.RASCUNHO.name, QuestionState.PUBLICADO.name))
            .fetch()
        val concepts = Concepts(db, rows.mapNotNull { it[v.CONCEPT_ID] ?: it[q.CONCEPT_ID] })
        val refs = db.selectFrom(r).where(r.QUESTION_ID.`in`(rows.map { it[q.ID] }.distinct())).fetch()
            .groupBy({ it.questionId to it.number }) { QuestionRef(it.sourceId, it.pageStart, it.pageEnd) }
        // Por questão, o rascunho manda; senão a publicada.
        return rows.groupBy { it[q.ID]!! }.map { (_, versions) ->
            val row = versions.firstOrNull { it[v.STATE] == QuestionState.RASCUNHO.name } ?: versions.first()
            val type = QuestionType.valueOf(row[v.TYPE]!!)
            val body: StoredQuestion = json.readValue(row[v.PAYLOAD]!!)
            val conceptId = row[v.CONCEPT_ID] ?: row[q.CONCEPT_ID]
            val draft = row[v.STATE] == QuestionState.RASCUNHO.name
            QuestionSummary(
                id = row[q.ID]!!,
                origin = QuestionOrigin.valueOf(row[q.ORIGIN]!!),
                type = type,
                stem = short(body.body.stem),
                conceptId = conceptId,
                structure = conceptId?.let(concepts::name),
                state = if (row[q.ARCHIVED_AT] !=
                    null
                ) {
                    QuestionState.ARQUIVADO
                } else {
                    QuestionState.valueOf(row[v.STATE]!!)
                },
                number = row[v.NUMBER]!!,
                publishedNumber = row[q.PUBLISHED_VERSION],
                updatedAt = row[v.UPDATED_AT]!!,
                archived = row[q.ARCHIVED_AT] != null,
                ready = draft &&
                    QuestionRules.problems(type, body.body, refs[row[q.ID]!! to row[v.NUMBER]!!].orEmpty()).isEmpty(),
            )
        }.filter { summary ->
            when (state) {
                null -> true
                QuestionState.RASCUNHO -> !summary.archived && summary.state == QuestionState.RASCUNHO
                QuestionState.PUBLICADO -> !summary.archived && summary.publishedNumber != null
                QuestionState.ARQUIVADO -> summary.archived
            }
        }.sortedWith(compareBy({ it.structure?.text?.lowercase() ?: "￿" }, { it.stem.lowercase() }))
    }

    @Transactional(readOnly = true)
    fun view(id: String): QuestionAdminView? {
        val question = db.selectFrom(q).where(q.ID.eq(id)).fetchOne() ?: return null
        val open = openVersion(id)
        val published = publishedVersion(id)
        val conceptId = (open ?: published)?.conceptId ?: question.conceptId
        val concepts = Concepts(db, listOfNotNull(conceptId))
        return QuestionAdminView(
            id = id,
            origin = QuestionOrigin.valueOf(question.origin),
            conceptId = conceptId,
            structure = conceptId?.let(concepts::name),
            field = question.field?.let(CardField::of),
            archived = question.archivedAt != null,
            open = open?.let(::versionView),
            published = published?.let(::versionView),
            attempts = db.fetchCount(
                db.selectDistinct(
                    ATTEMPT_QUESTION.ATTEMPT_ID,
                ).from(ATTEMPT_QUESTION).where(ATTEMPT_QUESTION.QUESTION_ID.eq(id)),
            ),
        )
    }

    /** Rascunho de questão para cada campo citado das fichas publicadas que ainda não tem uma. */
    fun generate(actorId: String): QuestionGenerationReport {
        val fichas = Fichas()
        val existing = generatedKeys()
        var created = 0
        var skipped = 0
        for (field in CardField.QUIZZED) {
            for (target in fichas.of(field)) {
                if (target.conceptId to field.key in existing) continue
                if (createFrom(fichas, field, target, actorId)) created++ else skipped++
            }
        }
        val report = QuestionGenerationReport(created, existing.size, skipped)
        audit.record(AuditAction.QUESTOES_GERADAS, actorId, null, detail = "$created rascunhos")
        return report
    }

    /**
     * Chamado quando uma ficha é publicada. Cria rascunho para campo novo e, nas questões geradas que usam
     * esta ficha, prepara versão nova com o texto atual. A publicada fica no ar até o dono conferir.
     */
    fun fichaPublished(itemId: String, actorId: String) {
        val muscle = db.fetchExists(
            CONTENT_ITEM,
            CONTENT_ITEM.ID.eq(itemId),
            CONTENT_ITEM.FICHA_TYPE.eq(FichaType.MUSCULO.name),
        )
        if (!muscle) return
        val fichas = Fichas()
        val existing = generatedKeys()
        for (field in CardField.QUIZZED) {
            val target = fichas.of(field).firstOrNull { it.itemId == itemId } ?: continue
            if (target.conceptId to field.key !in existing) createFrom(fichas, field, target, actorId)
        }
        val generated = db.select(q.ID, q.CONCEPT_ID, q.FIELD).from(q)
            .where(q.ORIGIN.eq(QuestionOrigin.FICHA.name), q.ARCHIVED_AT.isNull, q.PUBLISHED_VERSION.isNotNull).fetch()
        for (row in generated) {
            val id = row[q.ID]!!
            if (openVersion(id) != null) continue
            val published = publishedVersion(id) ?: continue
            val before = stored(published)
            if (before.basis.none { it.itemId == itemId }) continue
            val field = CardField.of(row[q.FIELD]!!)
            val target = fichas.of(field).firstOrNull { it.conceptId == row[q.CONCEPT_ID] } ?: continue
            val keep = before.basis.drop(1).map { it.conceptId }
            val distractors = pick(fichas, field, target, keep)
            if (distractors.size < MIN_DISTRACTORS) continue
            val (after, refs) = build(fichas, field, target, distractors)
            // Só o número da versão da ficha mudou: nada para conferir.
            if (after.body == before.body && refs.toSet() == references(id, published.number).toSet()) continue
            insertVersion(
                id, latestNumber(id) + 1, QuestionType.ESCOLHA_UNICA, after, target.conceptId, published.taxonomyId,
                published.difficulty?.let(Difficulty::valueOf), refs, actorId,
            )
            audit.record(AuditAction.QUESTAO_CRIADA, actorId, id, detail = "nova versão: a ficha mudou")
        }
    }

    @Transactional(readOnly = true)
    override fun published(filter: QuestionFilter): List<BankQuestion> = bank(
        v.STATE.eq(QuestionState.PUBLICADO.name).and(q.ARCHIVED_AT.isNull)
            .and(filter.type?.let { v.TYPE.eq(it.name) } ?: DSL.trueCondition())
            .and(filter.difficulty?.let { v.DIFFICULTY.eq(it.name) } ?: DSL.trueCondition()),
    ).filter { question ->
        (filter.regionId == null || (question.regionId ?: QuestionFilter.NO_REGION) == filter.regionId) &&
            (filter.topicId == null || filter.topicId in question.topicIds || filter.topicId == question.regionId) &&
            (filter.sourceId == null || question.sources.any { it.sourceId == filter.sourceId }) &&
            (filter.conceptId == null || question.conceptId == filter.conceptId)
    }

    @Transactional(readOnly = true)
    override fun published(ids: Collection<String>): List<BankQuestion> = if (ids.isEmpty()) {
        emptyList()
    } else {
        bank(
            v.STATE.eq(QuestionState.PUBLICADO.name).and(q.ARCHIVED_AT.isNull).and(q.ID.`in`(ids)),
        )
    }

    @Transactional(readOnly = true)
    override fun versions(keys: Collection<Pair<String, Int>>): Map<Pair<String, Int>, BankQuestion> =
        versions(keys, DSL.trueCondition())

    @Transactional(readOnly = true)
    override fun released(keys: Collection<Pair<String, Int>>): Map<Pair<String, Int>, BankQuestion> =
        versions(keys, v.PUBLISHED_AT.isNotNull)

    private fun versions(keys: Collection<Pair<String, Int>>, condition: Condition) = if (keys.isEmpty()) {
        emptyMap()
    } else {
        val wanted = keys.toSet()
        bank(q.ID.`in`(wanted.map { it.first }.distinct()).and(condition)).filter { it.id to it.number in wanted }
            .associateBy { it.id to it.number }
    }

    @Transactional(readOnly = true)
    override fun publishedQuizzes(): List<QuizPlan> = quizzes(QUIZ.STATE.eq(QuestionState.PUBLICADO.name))

    @Transactional(readOnly = true)
    override fun publishedQuiz(id: String): QuizPlan? =
        quizzes(QUIZ.STATE.eq(QuestionState.PUBLICADO.name).and(QUIZ.ID.eq(id))).firstOrNull()

    private fun quizzes(condition: Condition): List<QuizPlan> {
        val rows = db.selectFrom(QUIZ).where(condition).orderBy(QUIZ.PUBLISHED_AT.desc()).fetch()
        if (rows.isEmpty()) return emptyList()
        val questions = db.select(QUIZ_QUESTION.QUIZ_ID, QUIZ_QUESTION.QUESTION_ID).from(QUIZ_QUESTION)
            .where(QUIZ_QUESTION.QUIZ_ID.`in`(rows.map { it.id })).orderBy(QUIZ_QUESTION.POSITION).fetch()
            .groupBy({ it[QUIZ_QUESTION.QUIZ_ID]!! }) { it[QUIZ_QUESTION.QUESTION_ID]!! }
        return rows.map { QuizPlan(it.id, it.title, it.description, it.timeLimitMin, questions[it.id].orEmpty()) }
    }

    private fun bank(condition: Condition): List<BankQuestion> {
        val rows = db.select(v.asterisk()).from(v).join(q).on(q.ID.eq(v.QUESTION_ID)).where(condition).fetchInto(v)
        if (rows.isEmpty()) return emptyList()
        val concepts = Concepts(db, rows.mapNotNull { it.conceptId })
        val sources = db.select(r.QUESTION_ID, r.NUMBER, r.SOURCE_ID, r.PAGE_START, r.PAGE_END, SOURCE.TITLE).from(r)
            .join(SOURCE).on(SOURCE.ID.eq(r.SOURCE_ID)).where(r.QUESTION_ID.`in`(rows.map { it.questionId }.distinct()))
            .orderBy(r.SOURCE_ID, r.PAGE_START).fetch()
            .groupBy({ it[r.QUESTION_ID]!! to it[r.NUMBER]!! }) {
                CardSource(it[r.SOURCE_ID]!!, it[SOURCE.TITLE]!!, it[r.PAGE_START]!!, it[r.PAGE_END]!!)
            }
        return rows.map { row ->
            val chain = concepts.chain(row.taxonomyId ?: concepts.place(row.conceptId))
            BankQuestion(
                id = row.questionId,
                number = row.number,
                type = QuestionType.valueOf(row.type),
                body = stored(row).body,
                conceptId = row.conceptId,
                structure = row.conceptId?.let(concepts::name),
                regionId = chain.lastOrNull(),
                topicIds = chain.dropLast(1),
                difficulty = row.difficulty?.let(Difficulty::valueOf),
                sources = sources[row.questionId to row.number].orEmpty(),
            )
        }
    }

    /** O texto publicado de cada campo citado das fichas no ar, com a estrutura e a região. */
    private inner class Fichas {
        val concepts: Concepts
        private val byField: Map<String, List<FichaText>>

        init {
            val cv = CONTENT_VERSION
            val rows = db.select(CONTENT_ITEM.ID, CONTENT_ITEM.CONCEPT_ID, cv.NUMBER, cv.PAYLOAD).from(CONTENT_ITEM)
                .join(cv).on(cv.ITEM_ID.eq(CONTENT_ITEM.ID), cv.STATE.eq(VersionState.PUBLICADO.name))
                .where(CONTENT_ITEM.FICHA_TYPE.eq(FichaType.MUSCULO.name), CONTENT_ITEM.ARCHIVED_AT.isNull)
                .fetch()
            val refs = db.select(
                CONTENT_REFERENCE.ITEM_ID,
                CONTENT_REFERENCE.FIELD,
                CONTENT_REFERENCE.SOURCE_ID,
                CONTENT_REFERENCE.PAGE_START,
                CONTENT_REFERENCE.PAGE_END,
            ).from(CONTENT_REFERENCE)
                .join(cv).on(
                    cv.ITEM_ID.eq(CONTENT_REFERENCE.ITEM_ID),
                    cv.NUMBER.eq(CONTENT_REFERENCE.NUMBER),
                    cv.STATE.eq(VersionState.PUBLICADO.name),
                ).fetch().groupBy({ it[CONTENT_REFERENCE.ITEM_ID]!! to it[CONTENT_REFERENCE.FIELD]!! }) {
                    QuestionRef(
                        it[CONTENT_REFERENCE.SOURCE_ID]!!,
                        it[CONTENT_REFERENCE.PAGE_START]!!,
                        it[CONTENT_REFERENCE.PAGE_END]!!,
                    )
                }
            concepts = Concepts(db, rows.mapNotNull { it[CONTENT_ITEM.CONCEPT_ID] })
            byField = CardField.QUIZZED.associate { field ->
                field.key to rows.mapNotNull { row ->
                    val itemId = row[CONTENT_ITEM.ID]!!
                    val conceptId = row[CONTENT_ITEM.CONCEPT_ID] ?: return@mapNotNull null
                    val fields: Map<String, String> = json.readValue(row[cv.PAYLOAD]!!)
                    val text = fields[field.key]?.trim().orEmpty()
                    val sources = refs[itemId to field.key].orEmpty()
                    if (text.isEmpty() || sources.isEmpty()) return@mapNotNull null
                    FichaText(
                        itemId,
                        conceptId,
                        row[cv.NUMBER]!!,
                        text,
                        sources,
                        concepts.chain(concepts.place(conceptId)).lastOrNull(),
                    )
                }
            }
        }

        fun of(field: CardField) = byField[field.key].orEmpty()
    }

    private data class FichaText(
        val itemId: String,
        val conceptId: String,
        val number: Int,
        val text: String,
        val references: List<QuestionRef>,
        val regionId: String?,
    )

    private fun createFrom(fichas: Fichas, field: CardField, target: FichaText, actorId: String): Boolean {
        val distractors = pick(fichas, field, target, emptyList())
        if (distractors.size < MIN_DISTRACTORS) return false
        val (stored, refs) = build(fichas, field, target, distractors)
        val id = UUID.randomUUID().toString()
        db.insertInto(q).set(q.ID, id).set(q.ORIGIN, QuestionOrigin.FICHA.name).set(q.CONCEPT_ID, target.conceptId)
            .set(q.FIELD, field.key).set(q.CREATED_AT, now()).set(q.CREATED_BY, actorId).execute()
        insertVersion(id, 1, QuestionType.ESCOLHA_UNICA, stored, target.conceptId, null, null, refs, actorId)
        return true
    }

    /**
     * Até três erradas: primeiro as que a versão anterior já usava, depois as da mesma região, numa ordem
     * fixa por questão. Nenhuma parecida com a certa nem com outra errada.
     */
    private fun pick(fichas: Fichas, field: CardField, target: FichaText, keep: List<String>): List<FichaText> {
        val pool = fichas.of(field).filter {
            it.conceptId != target.conceptId &&
                !Similarity.similar(it.text, target.text)
        }
        val chosen = mutableListOf<FichaText>()
        val fits = { candidate: FichaText -> chosen.none { Similarity.similar(it.text, candidate.text) } }
        keep.mapNotNull { id -> pool.firstOrNull { it.conceptId == id } }.forEach { if (fits(it)) chosen += it }
        pool.filter { it !in chosen }
            .sortedWith(
                compareBy(
                    { if (it.regionId == target.regionId) 0 else 1 },
                    { "${target.conceptId}|${field.key}|${it.conceptId}".hashCode() },
                ),
            )
            .forEach { if (chosen.size < MAX_DISTRACTORS && fits(it)) chosen += it }
        return chosen.take(MAX_DISTRACTORS)
    }

    private fun build(
        fichas: Fichas,
        field: CardField,
        target: FichaText,
        distractors: List<FichaText>,
    ): Pair<StoredQuestion, List<QuestionRef>> {
        val name = fichas.concepts.name(target.conceptId).text
        val label = FIELD_LABELS.getValue(field)
        val body = QuestionBody(
            stem = "$name: ${field.question.replaceFirstChar(Char::lowercase)}",
            choices = listOf(Choice("c1", target.text, correct = true)) +
                distractors.mapIndexed { i, other ->
                    Choice(
                        "c${i + 2}",
                        other.text,
                        explanation = "Na ficha de ${fichas.concepts.name(other.conceptId).text}, esta é a $label.",
                    )
                },
        )
        val basis = (listOf(target) + distractors).map { Basis(it.itemId, it.conceptId, field.key, it.number) }
        val refs = (listOf(target) + distractors).flatMap { it.references }.distinct()
        return StoredQuestion(body, basis) to refs
    }

    private fun generatedKeys(): Set<Pair<String, String>> =
        db.select(q.CONCEPT_ID, q.FIELD).from(q).where(q.ORIGIN.eq(QuestionOrigin.FICHA.name)).fetch()
            .map { it[q.CONCEPT_ID]!! to it[q.FIELD]!! }.toSet()

    private fun insertVersion(
        id: String,
        number: Int,
        type: QuestionType,
        stored: StoredQuestion,
        conceptId: String?,
        taxonomyId: String?,
        difficulty: Difficulty?,
        references: List<QuestionRef>,
        actorId: String?,
    ) {
        db.insertInto(v).set(v.QUESTION_ID, id).set(v.NUMBER, number).set(v.STATE, QuestionState.RASCUNHO.name)
            .set(v.TYPE, type.name).set(v.PAYLOAD, json.writeValueAsString(stored)).set(v.CONCEPT_ID, conceptId)
            .set(v.TAXONOMY_ID, taxonomyId).set(v.DIFFICULTY, difficulty?.name).set(v.AUTHOR_ID, actorId)
            .set(v.CREATED_AT, now()).set(v.UPDATED_AT, now()).execute()
        writeReferences(id, number, references)
    }

    private fun writeReferences(id: String, number: Int, references: List<QuestionRef>) {
        db.deleteFrom(r).where(r.QUESTION_ID.eq(id), r.NUMBER.eq(number)).execute()
        references.distinctBy { it.sourceId to it.pageStart }.forEach {
            db.insertInto(r).set(r.QUESTION_ID, id).set(r.NUMBER, number).set(r.SOURCE_ID, it.sourceId)
                .set(r.PAGE_START, it.pageStart).set(r.PAGE_END, it.pageEnd).execute()
        }
    }

    private fun references(id: String, number: Int): List<QuestionRef> =
        db.selectFrom(r).where(r.QUESTION_ID.eq(id), r.NUMBER.eq(number)).orderBy(r.SOURCE_ID, r.PAGE_START)
            .fetch { QuestionRef(it.sourceId, it.pageStart, it.pageEnd) }

    private fun checkPlace(conceptId: String?, taxonomyId: String?) {
        val concepts = Concepts(db, listOfNotNull(conceptId))
        if (conceptId != null && !concepts.exists(conceptId)) {
            throw RuleException("ESTRUTURA_NAO_ENCONTRADA", "Esta estrutura não existe no catálogo.")
        }
        if (taxonomyId != null && !concepts.taxonomyExists(taxonomyId)) {
            throw RuleException("TEMA_NAO_ENCONTRADO", "Este tema não existe.")
        }
    }

    private fun versionView(record: QuestionVersionRecord): QuestionVersionView {
        val type = QuestionType.valueOf(record.type)
        val body = stored(record).body
        val references = references(record.questionId, record.number)
        return QuestionVersionView(
            number = record.number,
            state = QuestionState.valueOf(record.state),
            type = type,
            body = body,
            conceptId = record.conceptId,
            taxonomyId = record.taxonomyId,
            difficulty = record.difficulty?.let(Difficulty::valueOf),
            references = references,
            updatedAt = record.updatedAt,
            publishedAt = record.publishedAt,
            problems = if (record.state ==
                QuestionState.RASCUNHO.name
            ) {
                QuestionRules.problems(type, body, references)
            } else {
                emptyList()
            },
        )
    }

    private fun stored(record: QuestionVersionRecord): StoredQuestion = json.readValue(record.payload)

    private fun openVersion(id: String): QuestionVersionRecord? =
        db.selectFrom(v).where(v.QUESTION_ID.eq(id), v.STATE.eq(QuestionState.RASCUNHO.name)).fetchOne()

    private fun publishedVersion(id: String): QuestionVersionRecord? =
        db.selectFrom(v).where(v.QUESTION_ID.eq(id), v.STATE.eq(QuestionState.PUBLICADO.name)).fetchOne()

    private fun latestNumber(id: String): Int =
        db.select(DSL.max(v.NUMBER)).from(v).where(v.QUESTION_ID.eq(id)).fetchOne()?.value1() ?: 0

    private fun require(id: String) = db.selectFrom(q).where(q.ID.eq(id)).fetchOne()
        ?: throw NotFoundException("QUESTAO_NAO_ENCONTRADA", "Esta questão não existe.")

    private fun short(text: String) = if (text.length <= SHORT) text else text.take(SHORT - 1).trimEnd() + "…"

    private fun now() = clock.instant().toDb()

    private companion object {
        const val MIN_DISTRACTORS = 2
        const val MAX_DISTRACTORS = 3
        const val SHORT = 160
        val FIELD_LABELS = mapOf(
            CardField.ORIGEM to "origem",
            CardField.INSERCAO to "inserção",
            CardField.ACAO to "ação",
            CardField.INERVACAO to "inervação",
        )
    }
}
