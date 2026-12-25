package br.com.fisiovision.content.editorial

import br.com.fisiovision.content.ContentQueries
import br.com.fisiovision.content.EditableSource
import br.com.fisiovision.content.sources.ClosedSource
import br.com.fisiovision.content.sources.ClosedSources
import br.com.fisiovision.content.sources.SourceAdmin
import br.com.fisiovision.content.sources.SourceForm
import br.com.fisiovision.content.sources.UploadResult
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_PAGE
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import jakarta.validation.Valid
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.nio.file.Files

data class NewFicha(@field:NotBlank @field:Size(max = 200) val conceptId: String)

data class DraftRequest(val fields: Map<String, String>, val references: List<Reference>)

/** `contentChange`: a edição muda o que se estuda, e os cartões dos campos alterados voltam a ser novos. */
data class PublishRequest(val contentChange: Boolean = false)

/** Liberar exige o motivo: licença aberta ou autorização de quem tem o direito. */
data class ReadingRequest(val open: Boolean, @field:Size(max = 500) val basis: String?)

data class SourcePage(val sourceId: String, val page: Int, val pageCount: Int, val text: String)

/**
 * Conteúdo, gerido só pelo dono do app (ADMIN). O que vem com o app fica em rascunho até ele conferir com
 * a página da fonte e publicar. A permissão é conferida no método e na barreira de /admin.
 */
@RestController
@RequestMapping("/api/v1/admin/content")
class EditorialController(
    private val service: EditorialService,
    private val store: EditorialStore,
    private val sources: SourceAdmin,
    private val closed: ClosedSources,
    private val queries: ContentQueries,
    private val db: DSLContext,
) {
    @GetMapping("/items")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun items(@RequestParam state: VersionState?): List<ItemSummary> = store.summaries(state)

    @GetMapping("/items/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun item(@PathVariable id: String): ItemView =
        store.item(id) ?: throw NotFoundException("CONTEUDO_NAO_ENCONTRADO", "Este conteúdo não existe.")

    @PostMapping("/fichas")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(user: CurrentUser, @Valid @RequestBody body: NewFicha): ItemView =
        service.createFicha(body.conceptId, user.id)

    @PutMapping("/items/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun edit(user: CurrentUser, @PathVariable id: String, @RequestBody body: DraftRequest): ItemView =
        service.edit(id, Draft(body.fields, body.references), user.id)

    @DeleteMapping("/items/{id}/draft")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun discard(user: CurrentUser, @PathVariable id: String) = service.discard(id, user.id)

    @PostMapping("/items/{id}/revision")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun revise(user: CurrentUser, @PathVariable id: String): ItemView = service.startRevision(id, user.id)

    @PostMapping("/items/{id}/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun publish(user: CurrentUser, @PathVariable id: String, @RequestBody(required = false) body: PublishRequest?) =
        service.publish(id, user.id, body?.contentChange ?: false)

    @PostMapping("/items/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archive(user: CurrentUser, @PathVariable id: String) = service.archive(id, user.id)

    @GetMapping("/sources")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun sources(): List<EditableSource> = queries.editableSources()

    /** Fontes sem licença que sirva (ADR-0013), com o que ainda as segura. */
    @GetMapping("/sources/closed")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun closedSources(): List<ClosedSource> = closed.list()

    /** Apaga as que nada segura, com cópia do banco antes. Devolve as que ficaram. */
    @DeleteMapping("/sources/closed")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun deleteClosedSources(user: CurrentUser): List<ClosedSource> = closed.delete(user.id)

    @PostMapping("/sources")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun createSource(user: CurrentUser, @Valid @RequestBody body: SourceForm) = sources.create(body, user.id)

    @PutMapping("/sources/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun updateSource(user: CurrentUser, @PathVariable id: String, @Valid @RequestBody body: SourceForm) =
        sources.update(id, body, user.id)

    @PutMapping("/sources/{id}/reading")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun reading(user: CurrentUser, @PathVariable id: String, @Valid @RequestBody body: ReadingRequest) =
        sources.setReading(id, body.open, body.basis, user.id)

    @PostMapping("/sources/{id}/file", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun upload(user: CurrentUser, @PathVariable id: String, @RequestPart("file") file: MultipartFile): UploadResult {
        if (file.isEmpty) throw RuleException("ARQUIVO_VAZIO", "O arquivo veio vazio.")
        val temp = Files.createTempFile("fonte-", ".pdf")
        try {
            file.transferTo(temp)
            return sources.upload(id, temp, user.id)
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    /** Texto da página citada, para conferir o rascunho com a fonte sem sair da tela. */
    @GetMapping("/sources/{id}/pages/{page}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @Transactional(readOnly = true)
    fun page(@PathVariable id: String, @PathVariable page: Int): SourcePage {
        val file = db.select(SOURCE_FILE.SHA256, SOURCE_FILE.PAGE_COUNT).from(SOURCE_FILE)
            .where(SOURCE_FILE.SOURCE_ID.eq(id), SOURCE_FILE.STORAGE_ID.isNotNull)
            .orderBy(SOURCE_FILE.REGISTERED_AT.desc()).limit(1).fetchOne()
            ?: throw NotFoundException("SEM_ARQUIVO", "O arquivo desta fonte não está no servidor.")
        val text = db.select(SOURCE_PAGE.TEXT).from(SOURCE_PAGE)
            .where(
                SOURCE_PAGE.FILE_SHA256.eq(file[SOURCE_FILE.SHA256]),
                SOURCE_PAGE.PAGE.eq(page),
            ).fetchOne(SOURCE_PAGE.TEXT)
            ?: throw NotFoundException("PAGINA_NAO_ENCONTRADA", "Esta página não existe no arquivo.")
        return SourcePage(id, page, file[SOURCE_FILE.PAGE_COUNT]!!, text)
    }
}

@RestController
@RequestMapping("/api/v1/content")
class PublishedContentController(private val store: EditorialStore) {
    @GetMapping("/fichas")
    fun fichas(): List<PublishedEntry> = store.published(ContentKind.FICHA_ANATOMICA)

    @GetMapping("/fichas/{conceptId}")
    fun ficha(@PathVariable conceptId: String): PublishedView = store.published(ContentKind.FICHA_ANATOMICA, conceptId)
        ?: throw NotFoundException("SEM_FICHA_PUBLICADA", "Esta estrutura ainda não tem ficha publicada.")
}
