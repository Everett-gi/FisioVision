package br.com.fisiovision.content.cards

import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.web.NotFoundException
import jakarta.validation.Valid
import jakarta.validation.constraints.NotEmpty
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class PublishCards(@field:NotEmpty @field:Size(max = 2_000) val ids: List<String>)

data class PublishedCount(val published: Int)

/** Conferência dos cartões, só pelo dono do app. A permissão é conferida no método e na barreira de /admin. */
@RestController
@RequestMapping("/api/v1/admin/content/cards")
class CardController(private val cards: CardService) {
    @GetMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun list(@RequestParam state: CardState?): List<CardView> = cards.list(state)

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun card(@PathVariable id: String): CardView =
        cards.view(id) ?: throw NotFoundException("CARTAO_NAO_ENCONTRADO", "Este cartão não existe.")

    @PostMapping("/generate")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun generate(user: CurrentUser): GenerationReport = cards.generate(user.id)

    @PostMapping("/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun publish(user: CurrentUser, @Valid @RequestBody body: PublishCards): PublishedCount =
        PublishedCount(cards.publish(body.ids.distinct(), user.id))

    @PostMapping("/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archive(user: CurrentUser, @PathVariable id: String) = cards.archive(id, user.id)
}
