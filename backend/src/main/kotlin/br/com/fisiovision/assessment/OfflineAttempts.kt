package br.com.fisiovision.assessment

import br.com.fisiovision.content.BankQuestion
import br.com.fisiovision.content.QuestionBank
import br.com.fisiovision.content.QuestionFilter
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.platform.persistence.schema.tables.records.QuizAttemptRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ATTEMPT_QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ_ATTEMPT
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Duration
import java.time.Instant

/** Uma questão da tentativa como o aparelho a guarda: a versão mostrada, a ordem na tela e a resposta. */
data class AttemptLine(
    val position: Int,
    val questionId: String,
    val number: Int,
    val choices: List<String> = emptyList(),
    val rights: List<String> = emptyList(),
    val response: Response? = null,
    val answeredAt: String? = null,
    /** Só do servidor para o aparelho. O que o aparelho mandar aqui não é lido: quem corrige é o servidor. */
    val correct: Boolean? = null,
)

data class AttemptCopy(
    val id: String,
    val title: String,
    val mode: AttemptMode,
    val quizId: String?,
    val filters: QuestionFilter?,
    val startedAt: String,
    val deadlineAt: String?,
    val finishedAt: String?,
    val finishReason: FinishReason?,
    val correct: Int?,
    val questions: List<AttemptLine>,
)

data class GradedLine(
    val questionId: String,
    val number: Int,
    val correct: Boolean,
    val answered: Boolean,
    val at: String,
)

data class AssessmentSnapshot(
    val attempts: List<AttemptCopy>,
    /** Respostas corrigidas de tentativas mais antigas que as de cima: contam no desempenho. */
    val older: List<GradedLine>,
    /** Questões que a pessoa já viu em alguma tentativa: a prática põe na frente as que faltam. */
    val seen: List<String>,
    /** Versões usadas nas tentativas que já não são a do ar. */
    val versions: List<BankQuestion>,
)

/** Tentativa feita, ou continuada, sem internet. As horas já vêm acertadas pelo relógio do servidor. */
data class LateAttempt(
    val id: String,
    val title: String,
    val mode: AttemptMode,
    val quizId: String?,
    val filters: QuestionFilter?,
    val timeLimitMin: Int?,
    val startedAt: Instant,
    val finishedAt: Instant?,
    val questions: List<LateAnswer>,
)

data class LateAnswer(
    val questionId: String,
    val number: Int,
    val choices: List<String>,
    val rights: List<String>,
    val response: Response?,
    val answeredAt: Instant?,
)

enum class LateResult { GRAVADA, REPETIDA, RECUSADA }

/** As tentativas de uma pessoa indo para o aparelho dela e voltando (ADR-0021). */
@Service
@Transactional
class OfflineAttempts(
    private val db: DSLContext,
    private val bank: QuestionBank,
    private val attempts: AttemptService,
    private val json: JsonMapper,
) {
    private val a = QUIZ_ATTEMPT
    private val aq = ATTEMPT_QUESTION

    @Transactional(readOnly = true)
    fun snapshot(userId: String): AssessmentSnapshot {
        val rows = db.selectFrom(a).where(a.USER_ID.eq(userId)).orderBy(a.STARTED_AT.desc())
            .limit(AttemptService.MAX_HISTORY).fetch()
        val ids = rows.map { it.id }.toSet()
        val lines = db.selectFrom(aq).where(aq.ATTEMPT_ID.`in`(ids)).orderBy(aq.POSITION).fetch()
            .groupBy { it.attemptId }
        val onAir = bank.published(QuestionFilter()).map { it.id to it.number }.toSet()
        val used = lines.values.flatten().map { it.questionId to it.number }.toSet()
        return AssessmentSnapshot(
            attempts = rows.map { row ->
                AttemptCopy(
                    row.id, row.title, AttemptMode.valueOf(row.mode), row.quizId,
                    row.filters?.let { json.readValue<QuestionFilter>(it) }, row.startedAt, row.deadlineAt,
                    row.finishedAt, row.finishReason?.let(FinishReason::valueOf), row.correct,
                    lines[row.id].orEmpty().map {
                        val layout = json.readValue<Layout>(it.layout)
                        AttemptLine(
                            it.position,
                            it.questionId,
                            it.number,
                            layout.choices,
                            layout.rights,
                            it.answer?.let { answer -> json.readValue<Response>(answer) },
                            it.answeredAt,
                            it.correct?.let { right -> right == 1 },
                        )
                    },
                )
            },
            older = attempts.graded(userId).filter { it.attemptId !in ids }
                .map { GradedLine(it.questionId, it.number, it.correct, it.answered, it.at) },
            seen = db.selectDistinct(aq.QUESTION_ID).from(aq).join(a).on(a.ID.eq(aq.ATTEMPT_ID))
                .where(a.USER_ID.eq(userId)).fetchSet(aq.QUESTION_ID).filterNotNull().sorted(),
            versions = bank.versions(used - onAir).values.toList(),
        )
    }

    /**
     * Junta a tentativa do aparelho com a do servidor. O aparelho manda as escolhas; a nota e o gabarito são daqui.
     * Tentativa já finalizada não muda, e nada que ainda não foi ao ar entra.
     */
    fun merge(userId: String, late: LateAttempt): LateResult {
        val known = db.selectFrom(a).where(a.ID.eq(late.id)).fetchOne()
        if (known != null && known.userId != userId) return LateResult.RECUSADA
        if (known?.finishedAt != null) return LateResult.REPETIDA
        val attempt = known ?: create(userId, late)
        answer(attempt, late)
        val deadline = attempt.deadlineAt?.let(Instant::parse)
        val finished = late.finishedAt ?: return LateResult.GRAVADA
        val expired = deadline != null && finished >= deadline
        attempts.close(
            attempt,
            if (expired) FinishReason.TEMPO else FinishReason.ALUNO,
            if (expired) deadline else maxOf(finished, Instant.parse(attempt.startedAt)),
        )
        return LateResult.GRAVADA
    }

    private fun create(userId: String, late: LateAttempt): QuizAttemptRecord {
        val questions = late.questions
        if (questions.isEmpty() || questions.distinctBy { it.questionId }.size != questions.size) throw invalid()
        val versions = bank.released(questions.map { it.questionId to it.number })
        val plan = late.quizId?.let(bank::publishedQuiz)
        val limit = if (late.quizId == null) late.timeLimitMin else plan?.timeLimitMin ?: late.timeLimitMin
        db.insertInto(a).set(a.ID, late.id).set(a.USER_ID, userId).set(a.QUIZ_ID, plan?.id)
            .set(a.TITLE, plan?.title ?: title(late.title))
            .set(a.MODE, if (late.quizId != null) AttemptMode.PROVA.name else late.mode.name)
            .set(a.FILTERS, late.filters?.let(json::writeValueAsString)).set(a.STARTED_AT, late.startedAt.toDb())
            .set(a.DEADLINE_AT, limit?.let { late.startedAt.plus(Duration.ofMinutes(it.toLong())).toDb() })
            .set(a.TOTAL, questions.size).execute()
        questions.forEachIndexed { i, line ->
            val question = versions[line.questionId to line.number] ?: throw invalid()
            if (!fits(question, line)) throw invalid()
            db.insertInto(aq).set(aq.ATTEMPT_ID, late.id).set(aq.POSITION, i + 1).set(aq.QUESTION_ID, question.id)
                .set(aq.NUMBER, question.number)
                .set(aq.LAYOUT, json.writeValueAsString(Layout(line.choices, line.rights))).execute()
        }
        return db.selectFrom(a).where(a.ID.eq(late.id)).fetchOne()!!
    }

    /** A ordem na tela precisa ter as alternativas da questão, todas e só elas. */
    private fun fits(question: BankQuestion, line: LateAnswer): Boolean {
        val choices = when (question.type) {
            QuestionType.ESCOLHA_UNICA, QuestionType.ESCOLHA_MULTIPLA, QuestionType.ORDENACAO ->
                question.body.choices.map { it.key }

            else -> emptyList()
        }
        val rights = if (question.type == QuestionType.ASSOCIACAO) question.body.pairs.map { it.key } else emptyList()
        return line.choices.sorted() == choices.sorted() && line.rights.sorted() == rights.sorted()
    }

    private fun answer(attempt: QuizAttemptRecord, late: LateAttempt) {
        val given = late.questions.associateBy { it.questionId to it.number }
        val rows = db.selectFrom(aq).where(aq.ATTEMPT_ID.eq(attempt.id)).fetch()
        val versions = bank.versions(rows.map { it.questionId to it.number })
        val study = attempt.mode == AttemptMode.ESTUDO.name
        val limit = attempt.deadlineAt?.let { Instant.parse(it).plus(AttemptService.GRACE) }
        for (row in rows) {
            val line = given[row.questionId to row.number] ?: continue
            // No modo estudo, a primeira resposta conferida é a que vale, venha de onde vier.
            if (study && (row.answer != null || line.response == null)) continue
            val question = versions.getValue(row.questionId to row.number)
            val canonical = line.response?.let {
                Grader.canonical(question.type, question.body, it) ?: throw invalid()
            }
            val at = line.answeredAt ?: late.startedAt
            if (limit != null && at > limit) continue
            db.update(aq).set(aq.ANSWER, canonical?.let(json::writeValueAsString))
                .set(aq.ANSWERED_AT, canonical?.let { at.toDb() })
                .set(
                    aq.CORRECT,
                    if (study && canonical != null) {
                        if (Grader.correct(question.type, question.body, canonical)) 1 else 0
                    } else {
                        null
                    },
                )
                .where(aq.ATTEMPT_ID.eq(attempt.id), aq.POSITION.eq(row.position)).execute()
        }
    }

    private fun title(text: String) = text.trim().take(MAX_TITLE).ifEmpty { AttemptService.PRACTICE_TITLE }

    private fun invalid() = RuleException("TENTATIVA_INVALIDA", "Esta tentativa não confere com as questões do app.")

    private companion object {
        const val MAX_TITLE = 120
    }
}
