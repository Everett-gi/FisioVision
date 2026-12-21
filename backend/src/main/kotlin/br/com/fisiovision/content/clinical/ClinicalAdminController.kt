package br.com.fisiovision.content.clinical

import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.QuestionRef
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
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class NewClinical(val kind: ClinicalKind, @field:Size(max = 300) val title: String)

data class ClinicalDraftRequest(
    @field:Size(max = 300) val title: String,
    @field:Size(max = 2_000) val summary: String?,
    @field:Size(max = 2_000) val objective: String?,
    @field:Size(max = 200) val taxonomyId: String?,
    val body: ClinicalBody,
)

data class ClinicalReviewRequest(
    @field:Size(max = 2_000) val checked: List<QuestionRef>,
    val noRealPerson: Boolean?,
    @field:Size(max = 2_000) val note: String?,
)

/** Casos clínicos e protocolos, só pelo dono do app. */
@RestController
@RequestMapping("/api/v1/admin/clinical")
class ClinicalAdminController(private val clinical: ClinicalService) {
    @GetMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun list(@RequestParam kind: ClinicalKind): List<ClinicalSummary> = clinical.list(kind)

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun item(@PathVariable id: String): ClinicalAdminView = clinical.view(id)
        ?: throw NotFoundException("CLINICO_NAO_ENCONTRADO", "Este caso ou protocolo não existe.")

    @PostMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(user: CurrentUser, @Valid @RequestBody body: NewClinical): ClinicalAdminView =
        clinical.create(body.kind, body.title, user.id)

    @PutMapping("/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun edit(
        user: CurrentUser,
        @PathVariable id: String,
        @Valid @RequestBody body: ClinicalDraftRequest,
    ): ClinicalAdminView = clinical.edit(
        id,
        ClinicalDraft(body.title, body.summary, body.objective, body.taxonomyId, body.body),
        user.id,
    )

    @DeleteMapping("/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun discard(user: CurrentUser, @PathVariable id: String) = clinical.discard(id, user.id)

    /** Registra a revisão do rascunho. Editar depois disso a apaga. */
    @PostMapping("/{id}/review")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun review(
        user: CurrentUser,
        @PathVariable id: String,
        @Valid @RequestBody body: ClinicalReviewRequest,
    ): ClinicalAdminView =
        clinical.review(id, ReviewDeclaration(body.checked, body.noRealPerson == true, body.note), user.id)

    @PostMapping("/{id}/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun publish(user: CurrentUser, @PathVariable id: String): ClinicalAdminView = clinical.publish(id, user.id)

    @PostMapping("/{id}/revision")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun revision(user: CurrentUser, @PathVariable id: String): ClinicalAdminView = clinical.startRevision(id, user.id)

    @PostMapping("/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archive(user: CurrentUser, @PathVariable id: String) = clinical.archive(id, user.id)

    @PostMapping("/{id}/restore")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun restore(user: CurrentUser, @PathVariable id: String) = clinical.restore(id, user.id)
}
