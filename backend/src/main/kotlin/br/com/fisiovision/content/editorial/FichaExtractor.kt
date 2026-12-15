package br.com.fisiovision.content.editorial

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_PAGE
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.text.Normalizer

data class ExtractionReport(val created: Int, val alreadyHadFicha: Int, val needsManualWork: List<String>)

/** O que se leu de uma página. `ambiguous`: mais de uma estrutura descrita na mesma página. */
data class ParsedFicha(val fields: Map<String, String>, val ambiguous: Boolean)

/**
 * Lê "Origem:", "Inserção:", "Ação:" e "Inervação:" na página que a fonte usa para cada músculo
 * e cria rascunhos com a página citada em cada campo. Nada sai publicado: é ponto de partida para revisão.
 */
@Service
class FichaExtractor(private val db: DSLContext, private val editorial: EditorialService, private val audit: AuditLog) {
    @Transactional
    fun extract(sourceId: String, actorId: String): ExtractionReport {
        val pages = pages(sourceId)
        if (pages.isEmpty()) throw RuleException("SEM_ARQUIVO", "Envie o PDF desta fonte antes de extrair rascunhos.")
        val concepts = db.select(
            ANATOMY_CONCEPT.ID,
            ANATOMY_CONCEPT.NAME_PT,
            ANATOMY_CONCEPT.NAME_PT_PAGE,
        ).from(ANATOMY_CONCEPT)
            .where(ANATOMY_CONCEPT.NAME_PT_SOURCE.eq(sourceId), ANATOMY_CONCEPT.ID.startsWith("muscles--"))
            .orderBy(ANATOMY_CONCEPT.NAME_PT).fetch()

        var created = 0
        var existing = 0
        val manual = mutableListOf<String>()
        for (concept in concepts) {
            val page = concept[ANATOMY_CONCEPT.NAME_PT_PAGE]!!
            val name = concept[ANATOMY_CONCEPT.NAME_PT]!!
            val parsed = FichaParser.parse(pages[page].orEmpty())
            val fields = if (parsed.ambiguous) emptyMap() else parsed.fields
            val references = fields.keys.map { Reference(it, sourceId, page, page) }
            val itemId = editorial.createExtracted(concept[ANATOMY_CONCEPT.ID]!!, Draft(fields, references), actorId)
            when {
                itemId == null -> existing++
                else -> created++
            }
            if (itemId != null && (parsed.ambiguous || fields.size < 4)) manual += name
        }
        audit.record(AuditAction.RASCUNHOS_EXTRAIDOS, actorId, sourceId, detail = "$created rascunhos")
        return ExtractionReport(created, existing, manual)
    }

    private fun pages(sourceId: String): Map<Int, String> {
        val latest = db.select(SOURCE_FILE.SHA256).from(SOURCE_FILE)
            .where(SOURCE_FILE.SOURCE_ID.eq(sourceId), SOURCE_FILE.STORAGE_ID.isNotNull)
            .orderBy(SOURCE_FILE.REGISTERED_AT.desc()).limit(1).fetchOne(SOURCE_FILE.SHA256) ?: return emptyMap()
        return db.select(SOURCE_PAGE.PAGE, SOURCE_PAGE.TEXT).from(SOURCE_PAGE).where(SOURCE_PAGE.FILE_SHA256.eq(latest))
            .fetchMap(SOURCE_PAGE.PAGE, SOURCE_PAGE.TEXT).mapKeys { it.key!! }.mapValues { it.value.orEmpty() }
    }
}

object FichaParser {
    private val FIELDS = mapOf(
        "origem" to "origem",
        "insercao" to "insercao",
        "acao" to "acao",
        "inervacao" to "inervacao",
    )
    private val LABEL =
        Regex(
            """(?i)\b(origem|inser[cç][aã]o|a[cç][aã]o|inerva[cç][aã]o|formato|observa[cç][aã]o|obs|classifica[cç][aã]o|fun[cç][aã]o|aspecto cl[ií]nico|lembrete)\s*:""",
        )

    // Duas ou mais palavras em caixa alta seguidas: cabeçalho de slide que vazou para o fim do campo.
    private val HEADING = Regex("""\s(?:[A-ZÁÉÍÓÚÂÊÔÃÕÇ]{3,}[\s,()–-]+){2,}.*$""")

    fun parse(text: String): ParsedFicha {
        val flat = text.replace('•', ' ').replace(Regex("""\s+"""), " ").trim()
        val labels = LABEL.findAll(flat).toList()
        val fields = mutableMapOf<String, String>()
        labels.forEachIndexed { index, match ->
            val key = plain(match.groupValues[1])
            val field = FIELDS[key] ?: return@forEachIndexed
            if (field in fields) return@forEachIndexed
            val end = labels.getOrNull(index + 1)?.range?.first ?: flat.length
            val value = flat.substring(match.range.last + 1, end).replace(HEADING, "").trim().trimEnd(';', ',').trim()
            if (value.isNotEmpty()) fields[field] = value
        }
        val origins = labels.count { plain(it.groupValues[1]) == "origem" }
        return ParsedFicha(fields, ambiguous = origins > 1)
    }

    private fun plain(label: String) =
        Normalizer.normalize(label.lowercase(), Normalizer.Form.NFD).replace(Regex("""\p{M}"""), "").trim()
}
