package br.com.fisiovision.content.clinical

import br.com.fisiovision.content.CaseBody
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.platform.FisioVisionProperties
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/**
 * Traz os casos de `content/casos` como rascunho, depois das fontes e do catálogo de estruturas. Nada aqui
 * publica: quem estuda só vê o caso depois que o dono confere cada página citada (ADR-0012).
 */
@Component
@Order(3)
class ClinicalImporter(
    private val clinical: ClinicalService,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val files = properties.contentDir.resolve("casos").toFile().listFiles { it.extension == "json" }.orEmpty()
        val created = files.sorted().map { json.readValue<CaseFile>(it) }.count {
            val draft = ClinicalDraft(it.title, it.summary, it.objective, it.taxonomyId, ClinicalBody(case = it.case))
            clinical.importDraft(it.id, ClinicalKind.CASO, draft)
        }
        if (created > 0) log.info("Casos novos à espera da sua conferência: {}", created)
    }

    private data class CaseFile(
        val id: String,
        val title: String,
        val summary: String?,
        val objective: String?,
        val taxonomyId: String?,
        val case: CaseBody,
    )
}
