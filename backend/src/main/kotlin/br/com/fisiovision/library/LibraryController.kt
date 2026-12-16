package br.com.fisiovision.library

import br.com.fisiovision.content.Shelf
import br.com.fisiovision.content.ShelfItem
import br.com.fisiovision.content.ShelfSearch
import br.com.fisiovision.content.SourceRights
import br.com.fisiovision.content.SourceType
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.files.FileVault
import br.com.fisiovision.platform.web.NotFoundException
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.core.io.InputStreamResource
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

data class LibraryItem(
    val sourceId: String,
    val title: String,
    val authors: String?,
    val type: SourceType,
    val rights: SourceRights,
    val license: String?,
    val open: Boolean,
    val readingBasis: String?,
    val fileSha256: String,
    val pageCount: Int,
    val pagesWithoutText: Int,
    val marks: Int,
)

data class MarkRequest(
    @field:Min(1) @field:Max(10_000) val page: Int,
    val kind: MarkKind,
    val color: MarkColor?,
    @field:Size(max = 2_000) val quote: String?,
    @field:Size(max = 200) val prefix: String?,
    @field:Size(max = 200) val suffix: String?,
    @field:Min(0) val startOffset: Int?,
    @field:Min(1) val endOffset: Int?,
    @field:Size(max = 2_000) val note: String?,
)

/**
 * A biblioteca de quem está logado. O PDF sai decifrado só por aqui, nunca por endereço público, e só de
 * fonte com leitura liberada; o dono vê também as fechadas, para conferir. Fonte fechada para quem estuda
 * responde como se não existisse.
 */
@RestController
@RequestMapping("/api/v1/library")
class LibraryController(private val shelf: Shelf, private val vault: FileVault, private val marks: MarkService) {
    @GetMapping
    fun items(user: CurrentUser): List<LibraryItem> {
        val counts = marks.counts(user.id)
        return shelf.items(owner()).map { item(it, counts[it.file.sha256] ?: 0) }
    }

    @GetMapping("/{sourceId}")
    fun item(user: CurrentUser, @PathVariable sourceId: String): LibraryItem {
        val item = readable(sourceId)
        return item(item, marks.counts(user.id)[item.file.sha256] ?: 0)
    }

    /** O PDF, com suporte a pedaços (`Range`): o leitor baixa só as páginas que vai mostrar. */
    @GetMapping("/{sourceId}/file")
    fun file(
        user: CurrentUser,
        @PathVariable sourceId: String,
        @RequestHeader(HttpHeaders.RANGE, required = false) range: String?,
    ): ResponseEntity<InputStreamResource> {
        val item = readable(sourceId)
        return Ranges.serve(vault, item.file.storageId, MediaType.APPLICATION_PDF, "${item.sourceId}.pdf", range)
    }

    @GetMapping("/{sourceId}/search")
    fun search(user: CurrentUser, @PathVariable sourceId: String, @RequestParam q: String): ShelfSearch =
        shelf.search(readable(sourceId).file.sha256, q.take(MAX_QUERY))

    @GetMapping("/{sourceId}/marks")
    fun marks(user: CurrentUser, @PathVariable sourceId: String): List<MarkView> =
        marks.ofFile(user.id, readable(sourceId).file.sha256)

    /** Cria ou muda. O identificador vem do navegador: reenviar não duplica. */
    @PutMapping("/{sourceId}/marks/{id}")
    fun save(
        user: CurrentUser,
        @PathVariable sourceId: String,
        @PathVariable @Pattern(regexp = "^[A-Za-z0-9-]{8,64}$") id: String,
        @Valid @RequestBody body: MarkRequest,
    ): MarkView = marks.save(
        user.id,
        id,
        readable(sourceId),
        MarkInput(
            body.page, body.kind, body.color, body.quote, body.prefix, body.suffix, body.startOffset, body.endOffset,
            body.note,
        ),
    )

    @DeleteMapping("/{sourceId}/marks/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(user: CurrentUser, @PathVariable sourceId: String, @PathVariable id: String) = marks.delete(user.id, id)

    @GetMapping("/marks")
    fun allMarks(user: CurrentUser, @RequestParam q: String?, @RequestParam cor: MarkColor?): List<MarkView> =
        marks.search(user.id, q?.take(MAX_QUERY), cor)

    private fun readable(sourceId: String): ShelfItem = shelf.item(sourceId, owner())
        ?: throw NotFoundException("PDF_NAO_DISPONIVEL", "Este PDF não está disponível para leitura.")

    private fun owner() = SecurityContextHolder.getContext().authentication?.authorities.orEmpty().any {
        it.authority ==
            "conteudo:publicar"
    }

    private fun item(item: ShelfItem, marks: Int) = LibraryItem(
        item.sourceId, item.title, item.authors, item.type, item.rights, item.license, item.open, item.readingBasis,
        item.file.sha256, item.file.pageCount, item.file.pagesWithoutText, marks,
    )

    private companion object {
        const val MAX_QUERY = 200
    }
}
