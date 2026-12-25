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
import java.security.MessageDigest
import java.time.LocalDate
import java.util.HexFormat

/** A conferência feita por IA de um arquivo: o dia e a impressão digital do texto que ela leu. */
private data class AiCheck(val date: LocalDate, val sha256: String)

/**
 * Traz os protocolos de `content/protocolos` e os casos de `content/casos` como rascunho, depois das fontes, do
 * catálogo de estruturas, das questões e dos mapas. Os protocolos vêm antes porque o caso aponta para eles. O
 * rascunho em que ninguém mexeu acompanha o arquivo. Nada aqui publica: isso é do dono (ADR-0012 e ADR-0017).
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
        val signed = shipped.file("conferencia-clinica.json")
        val checks = signed?.let { json.readValue<Map<String, AiCheck>>(it) }.orEmpty()
        import("protocolos", ClinicalKind.PROTOCOLO, checks)
        import("casos", ClinicalKind.CASO, checks)
    }

    /** Um item por arquivo. A conferência só vale para o texto que a IA leu: arquivo mudado entra sem ela. */
    private fun import(folder: String, kind: ClinicalKind, checks: Map<String, AiCheck>) {
        val items = shipped.files(folder).map { file ->
            val text = file.readText()
            val item = json.readValue<ClinicalFile>(text)
            item to checks[item.id]?.takeIf { it.sha256 == fingerprint(text) }?.date
        }
        val id = { (item, _): Pair<ClinicalFile, LocalDate?> -> item.id }
        val added = shipped.importOnce(kind.name, items, id) { (item, checked) ->
            clinical.importDraft(item.id, kind, item.draft(), checked)
        }
        val changed = shipped.refresh(kind.name, items, id) { (item, checked) ->
            clinical.refreshDraft(item.id, kind, item.draft(), checked)
        }
        if (added + changed > 0) log.info("{}: {} rascunhos novos, {} atualizados", folder, added, changed)
    }

    /** SHA-256 do texto, com fim de linha do Unix: o mesmo arquivo vale no Windows e no Linux. */
    private fun fingerprint(text: String): String =
        HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.replace("\r\n", "\n").toByteArray()))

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
