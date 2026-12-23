package br.com.fisiovision.content.clinical

import br.com.fisiovision.content.CaseBody
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalLinks
import br.com.fisiovision.content.ProtocolBody
import br.com.fisiovision.content.shipped.ShippedDrafts
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/**
 * Traz os protocolos de `content/protocolos` e os casos de `content/casos` como rascunho, depois das fontes, do
 * catálogo de estruturas, das questões e dos mapas. Os protocolos vêm antes porque o caso aponta para eles. Nada
 * aqui publica: quem estuda só vê o item depois que o dono confere cada página citada (ADR-0012).
 */
@Component
@Order(8)
class ClinicalImporter(
    private val clinical: ClinicalService,
    private val json: JsonMapper,
    private val shipped: ShippedDrafts,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val protocols = import("protocolos", ClinicalKind.PROTOCOLO)
        if (protocols > 0) log.info("Protocolos novos à espera da sua conferência: {}", protocols)
        val cases = import("casos", ClinicalKind.CASO)
        if (cases > 0) log.info("Casos novos à espera da sua conferência: {}", cases)
    }

    /** Um item por arquivo. */
    private fun import(folder: String, kind: ClinicalKind): Int {
        val files = shipped.files(folder).map { json.readValue<ClinicalFile>(it) }
        return shipped.importOnce(kind.name, files, ClinicalFile::id) { clinical.importDraft(it.id, kind, it.draft()) }
    }

    private data class ClinicalFile(
        val id: String,
        val title: String,
        val summary: String?,
        val objective: String?,
        val taxonomyId: String?,
        val case: CaseBody?,
        val protocol: ProtocolBody?,
        val links: ClinicalLinks = ClinicalLinks(),
    ) {
        fun draft() = ClinicalDraft(title, summary, objective, taxonomyId, ClinicalBody(case, protocol, links))
    }
}
