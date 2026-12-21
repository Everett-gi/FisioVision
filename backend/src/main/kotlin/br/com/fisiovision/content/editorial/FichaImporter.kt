package br.com.fisiovision.content.editorial

import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.content.shipped.ShippedRef
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/** Traz as fichas de `content/fichas` como rascunho, uma por estrutura, com a página de cada campo. */
@Component
@Order(3)
class FichaImporter(
    private val editorial: EditorialService,
    private val shipped: ShippedDrafts,
    private val json: JsonMapper,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val fichas = shipped.files("fichas").flatMap { json.readValue<List<FichaFile>>(it) }
        val created = shipped.importOnce("FICHA", fichas, FichaFile::conceptId) {
            editorial.importDraft(it.conceptId, it.draft())
        }
        if (created > 0) log.info("Fichas novas à espera da sua conferência: {}", created)
    }

    private data class FichaFile(val conceptId: String, val fields: Map<String, FieldFile>) {
        fun draft() = Draft(
            fields.mapValues { it.value.text },
            fields.flatMap { (name, field) -> field.refs.map { Reference(name, it.source, it.page, it.to) } },
        )
    }

    private data class FieldFile(val text: String, val refs: List<ShippedRef>)
}
