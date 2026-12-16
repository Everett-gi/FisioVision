package br.com.fisiovision.assessment

import br.com.fisiovision.content.QuestionBank
import br.com.fisiovision.content.QuestionFilter
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

data class QuizCard(
    val id: String,
    val title: String,
    val description: String?,
    val timeLimitMin: Int?,
    val questions: Int,
)

data class AssessmentOverview(
    /** Questões no ar com os filtros escolhidos. */
    val available: Int,
    /** Das disponíveis, quantas a pessoa errou da última vez. */
    val missed: Int,
    val bank: Int,
    val quizzes: List<QuizCard>,
    val open: List<AttemptSummary>,
    val recent: List<AttemptSummary>,
)

data class AttemptPoint(val id: String, val title: String, val finishedAt: String, val correct: Int, val total: Int)

data class AssessmentStats(
    val answered: Int,
    val correct: Int,
    val regions: List<Score>,
    val types: List<Score>,
    val evolution: List<AttemptPoint>,
    val missed: Int,
    val attempts: List<AttemptSummary>,
)

@Service
@Transactional
class AssessmentInsights(private val attempts: AttemptService, private val bank: QuestionBank) {
    fun overview(userId: String, filter: QuestionFilter): AssessmentOverview {
        val available = bank.published(filter)
        val missed = attempts.missed(userId)
        val history = attempts.list(userId)
        val quizzes = bank.publishedQuizzes()
        val live = bank.published(quizzes.flatMap { it.questionIds }.toSet()).map { it.id }.toSet()
        return AssessmentOverview(
            available = available.size,
            missed = available.count { it.id in missed },
            bank = if (filter == QuestionFilter()) available.size else bank.published(QuestionFilter()).size,
            quizzes = quizzes.map {
                QuizCard(it.id, it.title, it.description, it.timeLimitMin, it.questionIds.count(live::contains))
            }
                .filter { it.questions > 0 },
            open = history.filter { it.finishedAt == null },
            recent = history.filter { it.finishedAt != null }.take(RECENT),
        )
    }

    fun stats(userId: String): AssessmentStats {
        val graded = attempts.graded(userId)
        val versions = bank.versions(graded.map { it.questionId to it.number }.toSet())
        fun scores(key: (AttemptService.Graded) -> String) = graded.groupBy(key).map { (k, rows) ->
            Score(k, rows.size, rows.count { it.correct })
        }.sortedBy { it.key }
        val history = attempts.list(userId)
        return AssessmentStats(
            answered = graded.size,
            correct = graded.count { it.correct },
            regions = scores { versions[it.questionId to it.number]?.regionId ?: AttemptService.SEM_REGIAO },
            types = scores { versions[it.questionId to it.number]?.type?.name ?: "?" },
            evolution = history.filter { it.finishedAt != null }.take(EVOLUTION).reversed()
                .map { AttemptPoint(it.id, it.title, it.finishedAt!!, it.correct!!, it.total) },
            missed = attempts.missed(userId).size,
            attempts = history,
        )
    }

    private companion object {
        const val RECENT = 5
        const val EVOLUTION = 30
    }
}
