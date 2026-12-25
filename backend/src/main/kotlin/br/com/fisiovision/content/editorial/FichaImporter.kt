package br.com.fisiovision.content.editorial

import br.com.fisiovision.content.shipped.AiCheck
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.content.shipped.ShippedRef
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.LocalDate

/**
 * Traz as fichas de `content/fichas` como rascunho, uma por estrutura, com a página de cada campo. O rascunho em que
 * ninguém mexeu acompanha o arquivo. A conferência da IA (`content/conferencia-fichas.json`) vale para o texto que ela
 * leu: arquivo mudado entra sem o selo (ADR-0019).
 */
@Component
@Order(3)
class FichaImporter(
    private val editorial: EditorialService,
    private val shipped: ShippedDrafts,
    private val json: JsonMapper,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val signed = shipped.file("conferencia-fichas.json")
        val checks = signed?.let { json.readValue<Map<String, AiCheck>>(it) }.orEmpty()
        val fichas = shipped.files("fichas").flatMap { file ->
            val text = file.readText()
            val checkedOn = checks[file.name]?.dayFor(text)
            json.readValue<List<FichaFile>>(text).map { it to it.setup(checkedOn) }
        }
        val id = { (ficha, _): Pair<FichaFile, FichaSetup> -> ficha.conceptId }
        val created = shipped.importOnce("FICHA", fichas, id) { (ficha, setup) ->
            editorial.importDraft(ficha.conceptId, ficha.draft(), setup)
        }
        val changed = shipped.refresh("FICHA", fichas, id) { (ficha, setup) ->
            editorial.refreshDraft(ficha.conceptId, ficha.draft(), setup)
        }
        if (created + changed > 0) {
            log.info("Fichas à espera da sua conferência: {} novas, {} atualizadas", created, changed)
        }
    }

    private data class FichaFile(
        val conceptId: String,
        val type: FichaType?,
        val group: String?,
        val cards: Boolean?,
        val fields: Map<String, FieldFile>,
    ) {
        fun setup(checkedOn: LocalDate?) = FichaSetup(type, group, cards ?: true, checkedOn)

        fun draft() = Draft(
            fields.mapValues { it.value.text },
            fields.flatMap { (name, field) -> field.refs.map { Reference(name, it.source, it.page, it.to) } },
        )
    }

    private data class FieldFile(val text: String, val refs: List<ShippedRef>)
}
