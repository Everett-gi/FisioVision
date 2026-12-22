package br.com.fisiovision.content.questions

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ_ATTEMPT
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ_QUESTION
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.util.UUID

data class QuizDraft(
    val title: String,
    val description: String?,
    val timeLimitMin: Int?,
    val questionIds: List<String>,
)

data class QuizAdminView(
    val id: String,
    val title: String,
    val description: String?,
    val timeLimitMin: Int?,
    val state: QuestionState,
    val questions: List<QuestionSummary>,
    val publishedAt: String?,
    val attempts: Int,
)

/**
 * Simulado é uma lista fixa de questões publicadas, montada pelo dono. Mexer no simulado depois não muda
 * tentativa já começada: a tentativa guarda as próprias questões e versões.
 */
@Service
@Transactional
class QuizService(
    private val db: DSLContext,
    private val questions: QuestionService,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun create(title: String, actorId: String): QuizAdminView {
        val id = UUID.randomUUID().toString()
        db.insertInto(
            QUIZ,
        ).set(QUIZ.ID, id).set(QUIZ.TITLE, cleanTitle(title)).set(QUIZ.STATE, QuestionState.RASCUNHO.name)
            .set(QUIZ.CREATED_AT, now()).set(QUIZ.CREATED_BY, actorId).set(QUIZ.UPDATED_AT, now()).execute()
        audit.record(AuditAction.SIMULADO_CRIADO, actorId, id)
        return view(id)!!
    }

    /**
     * Simulado que vem com o app: rascunho sem autor. A questão que o dono já descartou fica de fora. Devolve
     * falso quando não sobra nenhuma.
     */
    fun importDraft(id: String, draft: QuizDraft): Boolean {
        val found = existing(draft.questionIds)
        val questionIds = draft.questionIds.filter { it in found }
        if (questionIds.isEmpty()) return false
        db.insertInto(QUIZ).set(QUIZ.ID, id).set(QUIZ.TITLE, cleanTitle(draft.title))
            .set(QUIZ.STATE, QuestionState.RASCUNHO.name).set(QUIZ.CREATED_AT, now()).set(QUIZ.UPDATED_AT, now())
            .execute()
        write(id, draft.copy(questionIds = questionIds))
        audit.record(AuditAction.SIMULADO_CRIADO, actorId = null, targetId = id, detail = "veio com o app")
        return true
    }

    fun edit(id: String, draft: QuizDraft, actorId: String): QuizAdminView {
        require(id)
        write(id, draft)
        audit.record(AuditAction.SIMULADO_EDITADO, actorId, id)
        return view(id)!!
    }

    private fun write(id: String, draft: QuizDraft) {
        val ids = draft.questionIds.distinct()
        if (ids.size > MAX_QUESTIONS) {
            throw RuleException("QUESTOES_DEMAIS", "O simulado aceita até $MAX_QUESTIONS questões.")
        }
        val found = existing(ids)
        ids.firstOrNull { it !in found }
            ?.let { throw NotFoundException("QUESTAO_NAO_ENCONTRADA", "Questão que não existe: $it") }
        if (draft.timeLimitMin != null && draft.timeLimitMin !in 1..MAX_MINUTES) {
            throw RuleException("TEMPO_INVALIDO", "O tempo vai de 1 a $MAX_MINUTES minutos.")
        }
        db.update(QUIZ).set(QUIZ.TITLE, cleanTitle(draft.title))
            .set(QUIZ.DESCRIPTION, draft.description?.trim()?.take(MAX_DESCRIPTION)?.ifEmpty { null })
            .set(QUIZ.TIME_LIMIT_MIN, draft.timeLimitMin).set(QUIZ.UPDATED_AT, now()).where(QUIZ.ID.eq(id)).execute()
        db.deleteFrom(QUIZ_QUESTION).where(QUIZ_QUESTION.QUIZ_ID.eq(id)).execute()
        ids.forEachIndexed { i, questionId ->
            db.insertInto(QUIZ_QUESTION).set(QUIZ_QUESTION.QUIZ_ID, id).set(QUIZ_QUESTION.POSITION, i + 1)
                .set(QUIZ_QUESTION.QUESTION_ID, questionId).execute()
        }
    }

    private fun existing(ids: Collection<String>) =
        db.select(QUESTION.ID).from(QUESTION).where(QUESTION.ID.`in`(ids)).fetchSet(QUESTION.ID)

    /** Vai ao ar só com questões publicadas e no ar. */
    fun publish(id: String, actorId: String): QuizAdminView {
        val quiz = view(id) ?: throw NotFoundException("SIMULADO_NAO_ENCONTRADO", "Este simulado não existe.")
        if (quiz.questions.isEmpty()) throw RuleException("SIMULADO_VAZIO", "Escolha pelo menos uma questão.")
        quiz.questions.firstOrNull { it.publishedNumber == null || it.archived }?.let {
            throw RuleException("QUESTAO_FORA_DO_AR", "Esta questão não está no ar: ${it.stem}")
        }
        db.update(QUIZ).set(QUIZ.STATE, QuestionState.PUBLICADO.name).set(QUIZ.PUBLISHED_AT, now())
            .set(QUIZ.PUBLISHED_BY, actorId).set(QUIZ.UPDATED_AT, now()).where(QUIZ.ID.eq(id)).execute()
        audit.record(AuditAction.SIMULADO_PUBLICADO, actorId, id)
        return view(id)!!
    }

    fun archive(id: String, actorId: String) {
        require(id)
        db.update(
            QUIZ,
        ).set(QUIZ.STATE, QuestionState.ARQUIVADO.name).set(QUIZ.UPDATED_AT, now()).where(QUIZ.ID.eq(id)).execute()
        audit.record(AuditAction.SIMULADO_ARQUIVADO, actorId, id)
    }

    @Transactional(readOnly = true)
    fun list(): List<QuizAdminView> =
        db.select(QUIZ.ID).from(QUIZ).orderBy(QUIZ.UPDATED_AT.desc()).fetch(QUIZ.ID).mapNotNull { view(it!!) }

    @Transactional(readOnly = true)
    fun view(id: String): QuizAdminView? {
        val quiz = db.selectFrom(QUIZ).where(QUIZ.ID.eq(id)).fetchOne() ?: return null
        val order = db.select(QUIZ_QUESTION.QUESTION_ID).from(QUIZ_QUESTION).where(QUIZ_QUESTION.QUIZ_ID.eq(id))
            .orderBy(QUIZ_QUESTION.POSITION).fetch(QUIZ_QUESTION.QUESTION_ID)
        val summaries = questions.list(null).associateBy { it.id }
        return QuizAdminView(
            id = quiz.id,
            title = quiz.title,
            description = quiz.description,
            timeLimitMin = quiz.timeLimitMin,
            state = QuestionState.valueOf(quiz.state),
            questions = order.mapNotNull { summaries[it] },
            publishedAt = quiz.publishedAt,
            attempts = db.fetchCount(QUIZ_ATTEMPT, QUIZ_ATTEMPT.QUIZ_ID.eq(id)),
        )
    }

    private fun require(id: String) = db.selectFrom(QUIZ).where(QUIZ.ID.eq(id)).fetchOne()
        ?: throw NotFoundException("SIMULADO_NAO_ENCONTRADO", "Este simulado não existe.")

    private fun cleanTitle(title: String): String {
        val clean = title.trim().take(MAX_TITLE)
        if (clean.isEmpty()) throw RuleException("TITULO_VAZIO", "Dê um título ao simulado.")
        return clean
    }

    private fun now() = clock.instant().toDb()

    private companion object {
        const val MAX_QUESTIONS = 200
        const val MAX_MINUTES = 600
        const val MAX_TITLE = 120
        const val MAX_DESCRIPTION = 1_000
    }
}
