package br.com.fisiovision.content

import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.TAXONOMY_NODE
import org.jooq.DSLContext
import org.jooq.Record
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional

@Service
@Transactional(readOnly = true)
class ContentQueries(private val db: DSLContext) {
    fun regions(): List<TaxonomyNodeView> {
        val byParent = db.selectFrom(TAXONOMY_NODE).orderBy(TAXONOMY_NODE.POSITION, TAXONOMY_NODE.NAME)
            .fetch().groupBy { it.parentId }

        fun children(parent: String?): List<TaxonomyNodeView> =
            byParent[parent].orEmpty().map { TaxonomyNodeView(it.id, it.name, children(it.id)) }
        return children(null)
    }

    fun sources(): List<SourceView> = selectSources().orderBy(SOURCE.TITLE, SOURCE_FILE.REGISTERED_AT.desc())
        .fetch(::toView)
        .distinctBy { it.id } // fonte com mais de uma versão de arquivo: fica a mais nova

    /** Como o dono vê: com a observação editorial, que não vai para quem estuda. */
    fun editableSources(): List<EditableSource> {
        val notes = db.select(SOURCE.ID, SOURCE.EDITORIAL_NOTE).from(SOURCE).fetchMap(SOURCE.ID, SOURCE.EDITORIAL_NOTE)
        return sources().map { EditableSource(it, notes[it.id]) }
    }

    fun source(id: String): SourceView? = selectSources().where(SOURCE.ID.eq(id))
        .orderBy(SOURCE_FILE.REGISTERED_AT.desc()).limit(1).fetchOne(::toView)

    private fun selectSources() = db.select().from(SOURCE).leftJoin(SOURCE_FILE).on(SOURCE_FILE.SOURCE_ID.eq(SOURCE.ID))

    private fun toView(row: Record): SourceView {
        val source = row.into(SOURCE)
        return SourceView(
            id = source.id,
            type = SourceType.valueOf(source.type),
            title = source.title,
            authors = source.authors,
            publisher = source.publisher,
            edition = source.edition,
            year = source.publishedYear,
            isbn = source.isbn,
            doi = source.doi,
            url = source.url,
            rights = SourceRights.valueOf(source.rights),
            license = source.license,
            pageCount = row[SOURCE_FILE.PAGE_COUNT],
            pagesWithoutText = row[SOURCE_FILE.PAGES_WITHOUT_TEXT],
            fileStored = row[SOURCE_FILE.STORAGE_ID] != null,
            readable = source.reading == "LIBERADA" && row[SOURCE_FILE.STORAGE_ID] != null,
            readingBasis = source.readingBasis,
        )
    }
}

data class TaxonomyNodeView(val id: String, val name: String, val children: List<TaxonomyNodeView>)

enum class SourceType { LIVRO, APOSTILA, AULA, ARTIGO, DOCUMENTO, MODELO_3D, SITE }

enum class SourceRights { RESERVADO, LICENCA_ABERTA, NAO_INFORMADO }

data class EditableSource(val source: SourceView, val note: String?)

data class SourceView(
    val id: String,
    val type: SourceType,
    val title: String,
    val authors: String?,
    val publisher: String?,
    val edition: String?,
    val year: Int?,
    val isbn: String?,
    val doi: String?,
    val url: String?,
    val rights: SourceRights,
    val license: String?,
    val pageCount: Int?,
    val pagesWithoutText: Int?,
    /** O PDF está guardado no servidor (cifrado), não só citado. */
    val fileStored: Boolean,
    /** Quem estuda pode ler o PDF no app: o dono liberou e o arquivo está guardado. */
    val readable: Boolean,
    /** Por que a leitura foi liberada, como o dono escreveu. */
    val readingBasis: String?,
)
