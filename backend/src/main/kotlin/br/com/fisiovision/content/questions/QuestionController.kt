package br.com.fisiovision.content.questions

import br.com.fisiovision.content.Difficulty
import br.com.fisiovision.content.QuestionBody
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.web.NotFoundException
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class NewQuestion(val type: QuestionType, @field:Size(max = 200) val conceptId: String?)

data class QuestionDraftRequest(
    val type: QuestionType,
    val body: QuestionBody,
    @field:Size(max = 200) val conceptId: String?,
    @field:Size(max = 200) val taxonomyId: String?,
    val difficulty: Difficulty?,
    @field:Size(max = 30) val references: List<QuestionRef>,
)

data class PublishQuestions(@field:NotEmpty @field:Size(max = 2_000) val ids: List<String>)

data class QuestionsPublished(val published: Int)

data class NewQuiz(@field:Size(max = 200) val title: String)

data class QuizDraftRequest(
    @field:Size(max = 200) val title: String,
    @field:Size(max = 2_000) val description: String?,
    @field:Min(1) @field:Max(600) val timeLimitMin: Int?,
    @field:Size(max = 200) val questionIds: List<String>,
)

/** Banco de questões e simulados, só pelo dono do app. */
@RestController
@RequestMapping("/api/v1/admin")
class QuestionController(private val questions: QuestionService, private val quizzes: QuizService) {
    @GetMapping("/questions")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun list(@RequestParam state: QuestionState?): List<QuestionSummary> = questions.list(state)

    @GetMapping("/questions/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun question(@PathVariable id: String): QuestionAdminView =
        questions.view(id) ?: throw NotFoundException("QUESTAO_NAO_ENCONTRADA", "Esta questão não existe.")

    @PostMapping("/questions")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(user: CurrentUser, @Valid @RequestBody body: NewQuestion): QuestionAdminView =
        questions.create(body.type, body.conceptId, user.id)

    @PutMapping("/questions/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun edit(
        user: CurrentUser,
        @PathVariable id: String,
        @Valid @RequestBody body: QuestionDraftRequest,
    ): QuestionAdminView = questions.edit(
        id,
        QuestionDraft(body.type, body.body, body.conceptId, body.taxonomyId, body.difficulty, body.references),
        user.id,
    )

    @DeleteMapping("/questions/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun discard(user: CurrentUser, @PathVariable id: String) = questions.discard(id, user.id)

    @PostMapping("/questions/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun publish(user: CurrentUser, @Valid @RequestBody body: PublishQuestions): QuestionsPublished =
        QuestionsPublished(questions.publish(body.ids, user.id))

    @PostMapping("/questions/{id}/revision")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun revision(user: CurrentUser, @PathVariable id: String): QuestionAdminView = questions.startRevision(id, user.id)

    @PostMapping("/questions/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archive(user: CurrentUser, @PathVariable id: String) = questions.archive(id, user.id)

    @PostMapping("/questions/{id}/restore")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun restore(user: CurrentUser, @PathVariable id: String) = questions.restore(id, user.id)

    @PostMapping("/questions/generate")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun generate(user: CurrentUser): QuestionGenerationReport = questions.generate(user.id)

    @GetMapping("/quizzes")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun quizzes(): List<QuizAdminView> = quizzes.list()

    @GetMapping("/quizzes/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun quiz(@PathVariable id: String): QuizAdminView =
        quizzes.view(id) ?: throw NotFoundException("SIMULADO_NAO_ENCONTRADO", "Este simulado não existe.")

    @PostMapping("/quizzes")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun createQuiz(user: CurrentUser, @Valid @RequestBody body: NewQuiz): QuizAdminView =
        quizzes.create(body.title, user.id)

    @PutMapping("/quizzes/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun editQuiz(
        user: CurrentUser,
        @PathVariable id: String,
        @Valid @RequestBody body: QuizDraftRequest,
    ): QuizAdminView =
        quizzes.edit(id, QuizDraft(body.title, body.description, body.timeLimitMin, body.questionIds), user.id)

    @PostMapping("/quizzes/{id}/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun publishQuiz(user: CurrentUser, @PathVariable id: String): QuizAdminView = quizzes.publish(id, user.id)

    @PostMapping("/quizzes/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archiveQuiz(user: CurrentUser, @PathVariable id: String) = quizzes.archive(id, user.id)
}
