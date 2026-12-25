package br.com.fisiovision.study

import br.com.fisiovision.content.CardField
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.study.fsrs.Rating
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

private const val ID_PATTERN = "^[A-Za-z0-9-]{8,64}$"

data class ReviewRequest(
    /** Criado no navegador quando o cartão aparece. Reenviar o mesmo não conta duas vezes. */
    @field:Pattern(regexp = ID_PATTERN) val id: String,
    @field:NotBlank @field:Size(max = 64) val cardId: String,
    @field:Pattern(regexp = ID_PATTERN) val sessionId: String,
    val rating: Rating,
    @field:Min(1) val ordinal: Int,
    @field:Min(0) val durationMs: Long?,
)

data class SettingsRequest(
    @field:Min(0) @field:Max(200) val newPerDay: Int,
    @field:Min(10) @field:Max(2000) val reviewsPerDay: Int,
)

/** Estudo de quem está logado. Nenhum endpoint recebe o identificador de outra pessoa. */
@RestController
@RequestMapping("/api/v1/study")
class StudyController(
    private val study: StudyService,
    private val insights: StudyInsights,
    private val store: ReviewStore,
) {
    @GetMapping("/overview")
    fun overview(
        user: CurrentUser,
        @RequestParam regiao: String?,
        @RequestParam tema: String?,
        @RequestParam tipo: CardField?,
        @RequestParam sistema: String?,
    ): StudyOverview = insights.overview(user.id, StudyFilter(regiao, tema, tipo, sistema))

    @GetMapping("/next")
    fun next(
        user: CurrentUser,
        @RequestParam regiao: String?,
        @RequestParam tema: String?,
        @RequestParam tipo: CardField?,
        @RequestParam sistema: String?,
        /** Plano pago: quantos dias adiantar, de 1 a 7. */
        @RequestParam adiantar: Int?,
    ): NextCard = study.next(user.id, StudyFilter(regiao, tema, tipo, sistema), adiantar ?: 0)

    @PostMapping("/reviews")
    @ResponseStatus(HttpStatus.OK)
    fun review(user: CurrentUser, @Valid @RequestBody body: ReviewRequest): ReviewOutcome =
        study.answer(user.id, Answer(body.id, body.cardId, body.sessionId, body.rating, body.ordinal, body.durationMs))

    @GetMapping("/stats")
    fun stats(user: CurrentUser): StudyStats = insights.stats(user.id)

    @GetMapping("/settings")
    fun settings(user: CurrentUser): StudySettings = study.settings(user.id)

    @PutMapping("/settings")
    fun saveSettings(user: CurrentUser, @Valid @RequestBody body: SettingsRequest): StudySettings =
        study.saveSettings(user.id, StudySettings(body.newPerDay, body.reviewsPerDay))
}
