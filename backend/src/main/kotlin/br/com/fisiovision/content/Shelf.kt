package br.com.fisiovision.content

/** O arquivo mais novo guardado de uma fonte. `storageId` abre o arquivo cifrado no cofre. */
data class ShelfFile(
    val sha256: String,
    val fileName: String,
    val pageCount: Int,
    val pagesWithoutText: Int,
    val byteSize: Long,
    val storageId: String,
)

data class ShelfItem(
    val sourceId: String,
    val title: String,
    val authors: String?,
    val type: SourceType,
    val rights: SourceRights,
    val license: String?,
    /** O dono liberou a leitura para quem estuda. */
    val open: Boolean,
    val readingBasis: String?,
    val file: ShelfFile,
)

data class PageMatch(val page: Int, val snippet: String)

/** Resultado da busca no texto do PDF. As páginas sem texto (imagem) ficam fora, e a lista diz quais são. */
data class ShelfSearch(val matches: List<PageMatch>, val pagesWithoutText: List<Int>, val truncated: Boolean)

/**
 * O que a biblioteca lê do acervo: fontes com PDF guardado. Fonte fechada só aparece para quem pode
 * publicar conteúdo (o dono), para conferir; quem estuda só vê a liberada.
 */
interface Shelf {
    fun items(includeClosed: Boolean): List<ShelfItem>

    fun item(sourceId: String, includeClosed: Boolean): ShelfItem?

    fun search(sha256: String, query: String): ShelfSearch
}
