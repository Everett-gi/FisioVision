package br.com.fisiovision.content

import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.TAXONOMY_NODE
import org.jooq.DSLContext
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/**
 * Carrega `content/` no banco ao subir. Conteúdo é dado, não código: trocar o JSON e reiniciar basta.
 * Rodar de novo não duplica nada.
 */
@Component
@Order(1)
class ContentImporter(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    @Transactional
    override fun run(args: ApplicationArguments) {
        val nodes = json.readValue<List<TaxonomyEntry>>(properties.contentDir.resolve("taxonomia.json").toFile())
        val sources = json.readValue<List<SourceEntry>>(properties.contentDir.resolve("fontes.json").toFile())
        nodes.forEach(::insertNodeIfMissing)
        sources.forEach(::upsertSource)
        log.info("Conteúdo carregado: {} nós de taxonomia, {} fontes", nodes.size, sources.size)
    }

    // Só insere: depois da carga, a árvore pertence a quem edita pela aplicação.
    private fun insertNodeIfMissing(node: TaxonomyEntry) {
        db.insertInto(TAXONOMY_NODE)
            .set(TAXONOMY_NODE.ID, node.id)
            .set(TAXONOMY_NODE.PARENT_ID, node.parent)
            .set(TAXONOMY_NODE.KIND, node.kind)
            .set(TAXONOMY_NODE.NAME, node.name)
            .set(TAXONOMY_NODE.POSITION, node.position)
            .onConflict(TAXONOMY_NODE.ID).doNothing()
            .execute()
    }

    private fun upsertSource(entry: SourceEntry) {
        val values = db.newRecord(SOURCE).apply {
            id = entry.id
            type = entry.type
            title = entry.title
            authors = entry.authors
            publisher = entry.publisher
            edition = entry.edition
            publishedYear = entry.year
            isbn = entry.isbn
            doi = entry.doi
            url = entry.url
            rights = entry.rights
            license = entry.license
            editorialNote = entry.note
        }
        // Só acrescenta: depois da carga, a fonte é editada pela aplicação e o JSON não a sobrescreve.
        db.insertInto(SOURCE).set(values).onConflict(SOURCE.ID).doNothing().execute()
        entry.file?.let { file ->
            db.insertInto(SOURCE_FILE)
                .set(SOURCE_FILE.SHA256, file.sha256)
                .set(SOURCE_FILE.SOURCE_ID, entry.id)
                .set(SOURCE_FILE.FILE_NAME, file.name)
                .set(SOURCE_FILE.PAGE_COUNT, file.pages)
                .set(SOURCE_FILE.PAGES_WITHOUT_TEXT, file.pagesWithoutText)
                .onConflict(SOURCE_FILE.SHA256).doNothing()
                .execute()
        }
    }

    private data class TaxonomyEntry(
        val id: String,
        val parent: String,
        val kind: String,
        val name: String,
        val position: Int,
    )

    private data class SourceEntry(
        val id: String,
        val type: String,
        val title: String,
        val authors: String?,
        val publisher: String?,
        val edition: String?,
        val year: Int?,
        val isbn: String?,
        val doi: String?,
        val url: String?,
        val rights: String,
        val license: String?,
        val note: String?,
        val file: FileEntry?,
    )

    private data class FileEntry(val name: String, val sha256: String, val pages: Int, val pagesWithoutText: Int)
}
