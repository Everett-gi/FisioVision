package br.com.fisiovision.content.diagrams

import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.web.NotFoundException
import jakarta.validation.Valid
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
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class NewDiagram(val kind: DiagramKind, @field:Size(max = 300) val title: String)

data class DiagramDraftRequest(
    @field:Size(max = 300) val title: String,
    @field:Size(max = 3_000) val description: String?,
    @field:Size(max = 200) val taxonomyId: String?,
    val body: DiagramBody,
)

/** Mapas e linhas do tempo, só pelo dono do app. */
@RestController
@RequestMapping("/api/v1/admin/diagrams")
class DiagramAdminController(private val diagrams: DiagramService) {
    @GetMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun list(): List<DiagramSummary> = diagrams.list()

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun diagram(@PathVariable id: String): DiagramAdminView = diagrams.view(id)
        ?: throw NotFoundException("DIAGRAMA_NAO_ENCONTRADO", "Este mapa ou linha do tempo não existe.")

    @PostMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(user: CurrentUser, @Valid @RequestBody body: NewDiagram): DiagramAdminView =
        diagrams.create(body.kind, body.title, user.id)

    @PutMapping("/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun edit(
        user: CurrentUser,
        @PathVariable id: String,
        @Valid @RequestBody body: DiagramDraftRequest,
    ): DiagramAdminView =
        diagrams.edit(id, DiagramDraft(body.title, body.description, body.taxonomyId, body.body), user.id)

    @DeleteMapping("/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun discard(user: CurrentUser, @PathVariable id: String) = diagrams.discard(id, user.id)

    @PostMapping("/{id}/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun publish(user: CurrentUser, @PathVariable id: String): DiagramAdminView = diagrams.publish(id, user.id)

    @PostMapping("/{id}/revision")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun revision(user: CurrentUser, @PathVariable id: String): DiagramAdminView = diagrams.startRevision(id, user.id)

    @PostMapping("/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archive(user: CurrentUser, @PathVariable id: String) = diagrams.archive(id, user.id)

    @PostMapping("/{id}/restore")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun restore(user: CurrentUser, @PathVariable id: String) = diagrams.restore(id, user.id)

    @PostMapping("/generate")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun generate(user: CurrentUser): DiagramGenerationReport = diagrams.generate(user.id)
}

/** Mapas e linhas do tempo publicados. Abertos como as fichas: conteúdo conferido não pede login. */
@RestController
@RequestMapping("/api/v1/diagrams")
class DiagramController(private val diagrams: DiagramService) {
    @GetMapping
    fun list(): List<PublishedDiagram> = diagrams.published()

    @GetMapping("/{id}")
    fun diagram(@PathVariable id: String): PublishedDiagram = diagrams.published(id)
        ?: throw NotFoundException("DIAGRAMA_NAO_ENCONTRADO", "Este mapa ou linha do tempo não está no ar.")
}
