package br.com.fisiovision.content.sources

import br.com.fisiovision.content.PageMatch
import br.com.fisiovision.content.QuestionText
import br.com.fisiovision.content.Shelf
import br.com.fisiovision.content.ShelfFile
import br.com.fisiovision.content.ShelfItem
import br.com.fisiovision.content.ShelfSearch
import br.com.fisiovision.content.SourceRights
import br.com.fisiovision.content.SourceType
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_PAGE
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@Transactional(readOnly = true)
class ShelfService(private val db: DSLContext) : Shelf {
    override fun items(includeClosed: Boolean): List<ShelfItem> = select(DSL.trueCondition(), includeClosed)

    override fun item(sourceId: String, includeClosed: Boolean): ShelfItem? =
        select(SOURCE.ID.eq(sourceId), includeClosed).firstOrNull()

    /**
     * Busca sem acento nem caixa, página por página. O trecho devolvido é o texto original em volta do
     * achado. Páginas sem texto não entram, e a resposta lista quais são para a tela avisar.
     */
    override fun search(sha256: String, query: String): ShelfSearch {
        val pages = db.selectFrom(
            SOURCE_PAGE,
        ).where(SOURCE_PAGE.FILE_SHA256.eq(sha256)).orderBy(SOURCE_PAGE.PAGE).fetch()
        val empty = pages.filter { it.text.isBlank() }.map { it.page }
        val wanted = QuestionText.normalize(query)
        if (wanted.length < MIN_QUERY) return ShelfSearch(emptyList(), empty, false)
        val matches = mutableListOf<PageMatch>()
        for (page in pages) {
            if (page.text.isBlank()) continue
            val (folded, origin) = fold(page.text)
            var from = folded.indexOf(wanted)
            while (from >= 0) {
                val start = origin[from]
                val end = origin[(from + wanted.length - 1).coerceAtMost(origin.size - 1)] + 1
                matches += PageMatch(page.page, snippet(page.text, start, end))
                if (matches.size >= MAX_MATCHES) return ShelfSearch(matches, empty, true)
                from = folded.indexOf(wanted, from + wanted.length)
            }
        }
        return ShelfSearch(matches, empty, false)
    }

    private fun select(condition: Condition, includeClosed: Boolean): List<ShelfItem> {
        val f = SOURCE_FILE
        val rows = db.select(
            SOURCE.ID, SOURCE.TITLE, SOURCE.AUTHORS, SOURCE.TYPE, SOURCE.RIGHTS, SOURCE.LICENSE, SOURCE.READING,
            SOURCE.READING_BASIS, f.SHA256, f.FILE_NAME, f.PAGE_COUNT, f.PAGES_WITHOUT_TEXT, f.BYTE_SIZE, f.STORAGE_ID,
            f.REGISTERED_AT,
        ).from(SOURCE).join(f).on(f.SOURCE_ID.eq(SOURCE.ID), f.STORAGE_ID.isNotNull)
            .where(condition, if (includeClosed) DSL.trueCondition() else SOURCE.READING.eq(LIBERADA))
            .orderBy(SOURCE.TITLE, f.REGISTERED_AT.desc()).fetch()
        return rows.distinctBy { it[SOURCE.ID] }.map { row ->
            ShelfItem(
                sourceId = row[SOURCE.ID]!!,
                title = row[SOURCE.TITLE]!!,
                authors = row[SOURCE.AUTHORS],
                type = SourceType.valueOf(row[SOURCE.TYPE]!!),
                rights = SourceRights.valueOf(row[SOURCE.RIGHTS]!!),
                license = row[SOURCE.LICENSE],
                open = row[SOURCE.READING] == LIBERADA,
                readingBasis = row[SOURCE.READING_BASIS],
                file = ShelfFile(
                    row[f.SHA256]!!,
                    row[f.FILE_NAME]!!,
                    row[f.PAGE_COUNT]!!,
                    row[f.PAGES_WITHOUT_TEXT]!!,
                    (row[f.BYTE_SIZE] ?: 0).toLong(),
                    row[f.STORAGE_ID]!!,
                ),
            )
        }
    }

    /** Texto dobrado (sem acento, minúsculo, espaços únicos) e, para cada caractere dele, a posição no original. */
    private fun fold(text: String): Pair<String, IntArray> {
        val out = StringBuilder()
        val origin = ArrayList<Int>(text.length)
        var space = false
        text.forEachIndexed { i, char ->
            val folded = QuestionText.normalize(char.toString())
            if (folded.isEmpty()) {
                if (!space && out.isNotEmpty()) {
                    out.append(' ')
                    origin += i
                    space = true
                }
            } else {
                folded.forEach {
                    out.append(it)
                    origin += i
                }
                space = false
            }
        }
        return out.toString() to origin.toIntArray()
    }

    private fun snippet(text: String, start: Int, end: Int): String {
        val from = (start - CONTEXT).coerceAtLeast(0)
        val to = (end + CONTEXT).coerceAtMost(text.length)
        val body = text.substring(from, to).replace(Regex("\\s+"), " ").trim()
        return (if (from > 0) "…" else "") + body + (if (to < text.length) "…" else "")
    }

    private companion object {
        const val LIBERADA = "LIBERADA"
        const val MIN_QUERY = 2
        const val MAX_MATCHES = 100
        const val CONTEXT = 60
    }
}
