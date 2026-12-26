package br.com.fisiovision.assessment

import br.com.fisiovision.content.BankQuestion
import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.QuestionBank
import br.com.fisiovision.content.QuestionFilter
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.content.StructureName
import br.com.fisiovision.platform.persistence.schema.tables.records.AttemptQuestionRecord
import br.com.fisiovision.platform.persistence.schema.tables.records.QuizAttemptRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ATTEMPT_QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ_ATTEMPT
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import java.time.Instant

enum class AttemptMode { ESTUDO, PROVA }

enum class FinishReason { ALUNO, TEMPO }

data class Practice(
    val mode: AttemptMode,
    val filter: QuestionFilter,
    val count: Int,
    val timeLimitMin: Int?,
    val onlyMissed: Boolean,
    /** Questões escolhidas a dedo (as ligadas a um caso ou protocolo). Com elas, o filtro não conta. */
    val questionIds: List<String> = emptyList(),
)

data class StudentChoice(val key: String, val text: String)

data class ChoiceFeedback(val key: String, val correct: Boolean, val explanation: String?)

/** Aparece depois de responder no modo estudo, ou ao finalizar. Nunca antes. */
data class Feedback(
    val correct: Boolean,
    val choices: List<ChoiceFeedback>,
    val order: List<String>,
    val matches: Map<String, String>,
    val statementTrue: Boolean?,
    val accepted: List<String>,
    val explanation: String?,
    val sources: List<CardSource>,
)

/** A questão como quem estuda vê: sem gabarito, com as alternativas na ordem desta tentativa. */
data class StudentQuestion(
    val position: Int,
    val type: QuestionType,
    val stem: String,
    val choices: List<StudentChoice>,
    val lefts: List<StudentChoice>,
    val rights: List<StudentChoice>,
    val conceptId: String?,
    val structure: StructureName?,
    val regionId: String?,
    val response: Response?,
    val answeredAt: String?,
    val feedback: Feedback?,
)

data class Score(val key: String, val answered: Int, val correct: Int)

data class AttemptView(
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
    val total: Int,
    val answered: Int,
    /** Hora do servidor, para o relógio da página não depender do relógio do aparelho. */
    val now: String,
    val questions: List<StudentQuestion>,
    /** Acertos por região, depois de finalizar. */
    val regions: List<Score>,
)

data class AttemptSummary(
    val id: String,
    val title: String,
    val mode: AttemptMode,
    val quizId: String?,
    val startedAt: String,
    val deadlineAt: String?,
    val finishedAt: String?,
    val finishReason: FinishReason?,
    val correct: Int?,
    val total: Int,
    val answered: Int,
)

internal data class Layout(val choices: List<String> = emptyList(), val rights: List<String> = emptyList())

/**
 * Tentativas. Começar guarda a versão de cada questão e a ordem das alternativas; responder grava;
 * finalizar corrige pelo gabarito guardado e nunca de novo. Tudo por dono: ninguém lê tentativa alheia.
 */
@Service
@Transactional
class AttemptService(
    private val db: DSLContext,
    private val bank: QuestionBank,
    private val json: JsonMapper,
    private val clock: Clock,
) {
    private val a = QUIZ_ATTEMPT
    private val aq = ATTEMPT_QUESTION
    private val random = SecureRandom()

    fun startPractice(userId: String, id: String, practice: Practice): AttemptView {
        existing(userId, id)?.let { return it }
        val chosen = practice.questionIds
        var pool = if (chosen.isEmpty()) bank.published(practice.filter) else bank.published(chosen)
        if (practice.onlyMissed) {
            val missed = missed(userId)
            pool = pool.filter { it.id in missed }
        }
        if (pool.isEmpty()) {
            val what = if (practice.onlyMissed) "errada para refazer" else "publicada"
            throw RuleException("SEM_QUESTOES", "Nenhuma questão $what com esses filtros.")
        }
        val seen = db.selectDistinct(aq.QUESTION_ID).from(aq).join(a).on(a.ID.eq(aq.ATTEMPT_ID))
            .where(a.USER_ID.eq(userId)).fetchSet(aq.QUESTION_ID)
        // Embaralha e põe primeiro as que a pessoa ainda não viu.
        val picked = pool.shuffled(random).sortedBy { if (it.id in seen) 1 else 0 }.take(practice.count)
        val title = if (practice.onlyMissed) MISSED_TITLE else PRACTICE_TITLE
        return create(userId, id, title, practice.mode, null, practice.filter, practice.timeLimitMin, picked)
    }

    fun startQuiz(userId: String, id: String, quizId: String): AttemptView {
        existing(userId, id)?.let { return it }
        val plan =
            bank.publishedQuiz(quizId)
                ?: throw NotFoundException("SIMULADO_NAO_ENCONTRADO", "Este simulado não está no ar.")
        val available = bank.published(plan.questionIds).associateBy { it.id }
        val questions = plan.questionIds.mapNotNull { available[it] }
        if (questions.isEmpty()) throw RuleException("SEM_QUESTOES", "Este simulado está sem questões no ar.")
        return create(userId, id, plan.title, AttemptMode.PROVA, quizId, null, plan.timeLimitMin, questions)
    }

    fun view(userId: String, id: String): AttemptView = render(expire(own(userId, id)))

    fun list(userId: String): List<AttemptSummary> {
        val attempts = db.selectFrom(
            a,
        ).where(a.USER_ID.eq(userId)).orderBy(a.STARTED_AT.desc()).limit(MAX_HISTORY).fetch()
            .map(::expire)
        val answered = db.select(aq.ATTEMPT_ID, DSL.count()).from(aq)
            .where(aq.ATTEMPT_ID.`in`(attempts.map { it.id }), aq.ANSWER.isNotNull).groupBy(aq.ATTEMPT_ID).fetch()
            .associate { it.value1()!! to it.value2() }
        return attempts.map { summary(it, answered[it.id] ?: 0) }
    }

    /**
     * Grava a resposta. No modo prova dá para trocar até finalizar, e `null` apaga. No modo estudo a
     * resposta fica gravada ao conferir; reenviar a mesma não muda nada.
     */
    fun answer(userId: String, id: String, position: Int, response: Response?): StudentQuestion {
        val attempt = expire(own(userId, id))
        if (attempt.finishedAt != null) {
            if (attempt.finishReason ==
                FinishReason.TEMPO.name
            ) {
                throw conflict("TEMPO_ESGOTADO", "O tempo desta prova acabou.")
            }
            throw conflict("TENTATIVA_FINALIZADA", "Esta tentativa já foi finalizada.")
        }
        val row = db.selectFrom(aq).where(aq.ATTEMPT_ID.eq(id), aq.POSITION.eq(position)).fetchOne()
            ?: throw NotFoundException("QUESTAO_NAO_ENCONTRADA", "Esta tentativa não tem essa questão.")
        val question = version(row)
        val canonical = response?.let {
            Grader.canonical(question.type, question.body, it)
                ?: throw RuleException("RESPOSTA_INVALIDA", "Esta resposta não serve para esta questão.")
        }
        val mode = AttemptMode.valueOf(attempt.mode)
        if (mode == AttemptMode.ESTUDO) {
            if (row.answer != null) {
                if (canonical == json.readValue<Response>(row.answer!!)) return render(attempt).questions[position - 1]
                throw conflict("JA_RESPONDIDA", "No modo estudo a resposta fica gravada quando você confere.")
            }
            if (canonical == null) throw RuleException("RESPOSTA_VAZIA", "Escolha uma resposta antes de conferir.")
        }
        db.update(aq)
            .set(aq.ANSWER, canonical?.let(json::writeValueAsString))
            .set(aq.ANSWERED_AT, canonical?.let { now().toDb() })
            .set(
                aq.CORRECT,
                if (mode == AttemptMode.ESTUDO &&
                    canonical != null
                ) {
                    bit(Grader.correct(question.type, question.body, canonical))
                } else {
                    null
                },
            )
            .where(aq.ATTEMPT_ID.eq(id), aq.POSITION.eq(position)).execute()
        return render(own(userId, id)).questions[position - 1]
    }

    /** Corrige e fecha. Finalizar de novo devolve a mesma nota. */
    fun finish(userId: String, id: String): AttemptView {
        val attempt = expire(own(userId, id))
        if (attempt.finishedAt == null) close(attempt, FinishReason.ALUNO, now())
        return render(own(userId, id))
    }

    /** Questões publicadas cuja resposta mais recente desta pessoa foi errada. */
    @Transactional(readOnly = true)
    fun missed(userId: String): Set<String> =
        graded(userId).groupBy { it.questionId }.mapValues { (_, rows) -> rows.maxBy { it.at } }
            .filterValues { !it.correct && it.answered }.keys

    internal data class Graded(
        val questionId: String,
        val number: Int,
        val correct: Boolean,
        val answered: Boolean,
        val at: String,
        val attemptId: String,
    )

    /** Respostas já corrigidas: as do modo estudo e as de tentativas finalizadas. */
    internal fun graded(userId: String): List<Graded> =
        db.select(aq.QUESTION_ID, aq.NUMBER, aq.CORRECT, aq.ANSWER, aq.ANSWERED_AT, a.FINISHED_AT, a.ID).from(aq)
            .join(a).on(a.ID.eq(aq.ATTEMPT_ID)).where(a.USER_ID.eq(userId), aq.CORRECT.isNotNull).fetch {
                Graded(
                    it[aq.QUESTION_ID]!!,
                    it[aq.NUMBER]!!,
                    it[aq.CORRECT] == 1,
                    it[aq.ANSWER] != null,
                    it[aq.ANSWERED_AT] ?: it[a.FINISHED_AT]!!,
                    it[a.ID]!!,
                )
            }

    private fun create(
        userId: String,
        id: String,
        title: String,
        mode: AttemptMode,
        quizId: String?,
        filter: QuestionFilter?,
        timeLimitMin: Int?,
        questions: List<BankQuestion>,
    ): AttemptView {
        val start = now()
        db.insertInto(a).set(a.ID, id).set(a.USER_ID, userId).set(a.QUIZ_ID, quizId).set(a.TITLE, title)
            .set(
                a.MODE,
                mode.name,
            ).set(a.FILTERS, filter?.let(json::writeValueAsString)).set(a.STARTED_AT, start.toDb())
            .set(a.DEADLINE_AT, timeLimitMin?.let { start.plus(Duration.ofMinutes(it.toLong())).toDb() })
            .set(a.TOTAL, questions.size).execute()
        questions.forEachIndexed { i, question ->
            db.insertInto(aq).set(aq.ATTEMPT_ID, id).set(aq.POSITION, i + 1).set(aq.QUESTION_ID, question.id)
                .set(aq.NUMBER, question.number).set(aq.LAYOUT, json.writeValueAsString(layout(question))).execute()
        }
        return render(own(userId, id))
    }

    /** Ordem das alternativas desta pessoa. Na ordenação, nunca começa já na ordem certa. */
    private fun layout(question: BankQuestion): Layout = when (question.type) {
        QuestionType.ESCOLHA_UNICA, QuestionType.ESCOLHA_MULTIPLA -> Layout(
            choices = question.body.choices.map {
                it.key
            }.shuffled(random),
        )

        QuestionType.ORDENACAO -> {
            val right = question.body.choices.map { it.key }
            var shown = right.shuffled(random)
            while (shown == right && right.size > 1) shown = right.shuffled(random)
            Layout(choices = shown)
        }

        QuestionType.ASSOCIACAO -> {
            val keys = question.body.pairs.map { it.key }
            var shown = keys.shuffled(random)
            while (shown == keys && keys.size > 1) shown = keys.shuffled(random)
            Layout(rights = shown)
        }

        QuestionType.VERDADEIRO_FALSO, QuestionType.RESPOSTA_CURTA -> Layout()
    }

    private fun existing(userId: String, id: String): AttemptView? {
        val attempt = db.selectFrom(a).where(a.ID.eq(id)).fetchOne() ?: return null
        if (attempt.userId !=
            userId
        ) {
            throw conflict("TENTATIVA_EXISTE", "Este identificador de tentativa já foi usado.")
        }
        return render(expire(attempt))
    }

    /** Prova com tempo vencido fecha sozinha, na hora do prazo, com o que estava respondido. */
    private fun expire(attempt: QuizAttemptRecord): QuizAttemptRecord {
        val deadline = attempt.deadlineAt?.let(Instant::parse) ?: return attempt
        if (attempt.finishedAt != null || now().isBefore(deadline.plus(GRACE))) return attempt
        close(attempt, FinishReason.TEMPO, deadline)
        return db.selectFrom(a).where(a.ID.eq(attempt.id)).fetchOne()!!
    }

    internal fun close(attempt: QuizAttemptRecord, reason: FinishReason, at: Instant) {
        val rows = db.selectFrom(aq).where(aq.ATTEMPT_ID.eq(attempt.id)).fetch()
        val versions = bank.versions(rows.map { it.questionId to it.number })
        var correct = 0
        for (row in rows) {
            val question = versions.getValue(row.questionId to row.number)
            val right =
                row.answer?.let { Grader.correct(question.type, question.body, json.readValue<Response>(it)) } ?: false
            if (right) correct++
            db.update(
                aq,
            ).set(aq.CORRECT, bit(right)).where(aq.ATTEMPT_ID.eq(attempt.id), aq.POSITION.eq(row.position)).execute()
        }
        // Só fecha se ainda estiver aberta: duas chamadas juntas não corrigem duas vezes.
        db.update(a).set(a.FINISHED_AT, at.toDb()).set(a.FINISH_REASON, reason.name).set(a.CORRECT, correct)
            .where(a.ID.eq(attempt.id), a.FINISHED_AT.isNull).execute()
    }

    private fun render(attempt: QuizAttemptRecord): AttemptView {
        val rows = db.selectFrom(aq).where(aq.ATTEMPT_ID.eq(attempt.id)).orderBy(aq.POSITION).fetch()
        val versions = bank.versions(rows.map { it.questionId to it.number })
        val finished = attempt.finishedAt != null
        val mode = AttemptMode.valueOf(attempt.mode)
        val questions = rows.map { row ->
            val question = versions.getValue(row.questionId to row.number)
            val showFeedback = finished || (mode == AttemptMode.ESTUDO && row.answer != null)
            student(row, question, if (showFeedback) feedback(question, row) else null)
        }
        val regions = if (!finished) {
            emptyList()
        } else {
            questions.groupBy { it.regionId ?: QuestionFilter.NO_REGION }.map { (region, list) ->
                Score(region, list.size, list.count { it.feedback?.correct == true })
            }.sortedBy { it.key }
        }
        return AttemptView(
            id = attempt.id,
            title = attempt.title,
            mode = mode,
            quizId = attempt.quizId,
            filters = attempt.filters?.let { json.readValue<QuestionFilter>(it) },
            startedAt = attempt.startedAt,
            deadlineAt = attempt.deadlineAt,
            finishedAt = attempt.finishedAt,
            finishReason = attempt.finishReason?.let(FinishReason::valueOf),
            correct = attempt.correct,
            total = attempt.total,
            answered = rows.count { it.answer != null },
            now = now().toDb(),
            questions = questions,
            regions = regions,
        )
    }

    private fun student(row: AttemptQuestionRecord, question: BankQuestion, feedback: Feedback?): StudentQuestion {
        val layout = json.readValue<Layout>(row.layout)
        val choices = question.body.choices.associateBy { it.key }
        val pairs = question.body.pairs.associateBy { it.key }
        return StudentQuestion(
            position = row.position,
            type = question.type,
            stem = question.body.stem,
            choices = layout.choices.map { StudentChoice(it, choices.getValue(it).text) },
            lefts = question.body.pairs.map { StudentChoice(it.key, it.left) },
            rights = layout.rights.map { StudentChoice(it, pairs.getValue(it).right) },
            conceptId = question.conceptId,
            structure = question.structure,
            regionId = question.regionId,
            response = row.answer?.let { json.readValue<Response>(it) },
            answeredAt = row.answeredAt,
            feedback = feedback,
        )
    }

    private fun feedback(question: BankQuestion, row: AttemptQuestionRecord): Feedback {
        val body = question.body
        val response = row.answer?.let { json.readValue<Response>(it) }
        return Feedback(
            correct = response != null && Grader.correct(question.type, body, response),
            choices = body.choices.map { ChoiceFeedback(it.key, it.correct, it.explanation) },
            order = if (question.type == QuestionType.ORDENACAO) body.choices.map { it.key } else emptyList(),
            matches = body.pairs.associate { it.key to it.key },
            statementTrue = body.statementTrue,
            accepted = body.accepted,
            explanation = body.explanation,
            sources = question.sources,
        )
    }

    private fun summary(attempt: QuizAttemptRecord, answered: Int) = AttemptSummary(
        attempt.id, attempt.title,
        AttemptMode.valueOf(
            attempt.mode,
        ),
        attempt.quizId, attempt.startedAt, attempt.deadlineAt,
        attempt.finishedAt, attempt.finishReason?.let(FinishReason::valueOf), attempt.correct, attempt.total, answered,
    )

    private fun version(row: AttemptQuestionRecord): BankQuestion =
        bank.versions(listOf(row.questionId to row.number)).getValue(row.questionId to row.number)

    private fun own(userId: String, id: String): QuizAttemptRecord =
        db.selectFrom(a).where(a.ID.eq(id), a.USER_ID.eq(userId)).fetchOne()
            ?: throw NotFoundException("TENTATIVA_NAO_ENCONTRADA", "Esta tentativa não existe.")

    private fun conflict(code: String, message: String) = ApiException(HttpStatus.CONFLICT, code, message)

    private fun bit(value: Boolean) = if (value) 1 else 0

    private fun now(): Instant = clock.instant()

    internal companion object {
        const val MAX_HISTORY = 100
        const val PRACTICE_TITLE = "Prática rápida"
        const val MISSED_TITLE = "Refazer as erradas"
        val GRACE: Duration = Duration.ofSeconds(5)
    }
}
