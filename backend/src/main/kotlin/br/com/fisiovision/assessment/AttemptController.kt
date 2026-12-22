package br.com.fisiovision.assessment

import br.com.fisiovision.content.Difficulty
import br.com.fisiovision.content.QuestionFilter
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.web.RuleException
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RestController

private const val ID_PATTERN = "^[A-Za-z0-9-]{8,64}$"

data class StartAttempt(
    /** Criado no navegador. Repetir o mesmo início devolve a mesma tentativa. */
    @field:Pattern(regexp = ID_PATTERN) val id: String,
    /** Simulado do dono. Sem ele, é prática com os filtros abaixo. */
    @field:Size(max = 64) val quizId: String?,
    val mode: AttemptMode?,
    @field:Size(max = 200) val regionId: String?,
    @field:Size(max = 200) val topicId: String?,
    val type: QuestionType?,
    val difficulty: Difficulty?,
    @field:Size(max = 200) val sourceId: String?,
    @field:Size(max = 200) val conceptId: String?,
    @field:Min(1) @field:Max(50) val count: Int?,
    @field:Min(1) @field:Max(240) val timeLimitMin: Int?,
    val onlyMissed: Boolean?,
    @field:Size(max = 50) val questionIds: List<String>?,
)

data class AnswerRequest(val response: Response?)

/** Questionários de quem está logado. Nenhum endpoint recebe o identificador de outra pessoa. */
@RestController
@RequestMapping("/api/v1/quiz")
class AttemptController(private val attempts: AttemptService, private val insights: AssessmentInsights) {
    @GetMapping("/overview")
    fun overview(
        user: CurrentUser,
        @RequestParam regiao: String?,
        @RequestParam tema: String?,
        @RequestParam tipo: QuestionType?,
        @RequestParam dificuldade: Difficulty?,
        @RequestParam fonte: String?,
        @RequestParam estrutura: String?,
    ): AssessmentOverview =
        insights.overview(user.id, QuestionFilter(regiao, tema, tipo, dificuldade, fonte, estrutura))

    @PostMapping("/attempts")
    fun start(user: CurrentUser, @Valid @RequestBody body: StartAttempt): AttemptView {
        if (body.quizId != null) return attempts.startQuiz(user.id, body.id, body.quizId)
        val practice = Practice(
            mode = body.mode ?: throw RuleException("MODO_FALTANDO", "Escolha estudo ou prova."),
            filter = QuestionFilter(
                body.regionId,
                body.topicId,
                body.type,
                body.difficulty,
                body.sourceId,
                body.conceptId,
            ),
            count = body.count ?: DEFAULT_COUNT,
            timeLimitMin = body.timeLimitMin,
            onlyMissed = body.onlyMissed == true,
            questionIds = body.questionIds.orEmpty(),
        )
        return attempts.startPractice(user.id, body.id, practice)
    }

    @GetMapping("/attempts")
    fun list(user: CurrentUser): List<AttemptSummary> = attempts.list(user.id)

    @GetMapping("/attempts/{id}")
    fun attempt(user: CurrentUser, @PathVariable id: String): AttemptView = attempts.view(user.id, id)

    @PutMapping("/attempts/{id}/questions/{position}")
    fun answer(
        user: CurrentUser,
        @PathVariable id: String,
        @PathVariable position: Int,
        @Valid @RequestBody body: AnswerRequest,
    ): StudentQuestion = attempts.answer(user.id, id, position, body.response)

    @PostMapping("/attempts/{id}/finish")
    fun finish(user: CurrentUser, @PathVariable id: String): AttemptView = attempts.finish(user.id, id)

    @GetMapping("/stats")
    fun stats(user: CurrentUser): AssessmentStats = insights.stats(user.id)

    private companion object {
        const val DEFAULT_COUNT = 10
    }
}
