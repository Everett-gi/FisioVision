package br.com.fisiovision.content.sources

import br.com.fisiovision.content.SourceRights

/**
 * Licenças que servem ao app (ADR-0013): deixam adaptar e usar com fim comercial. NC e ND ficam de fora
 * porque há plano pago e porque o conteúdo é reescrito.
 */
object OpenLicense {
    private val ACCEPTED = Regex("""^(cc0|cc[ -]by([ -]sa)?|dom[ií]nio p[uú]blico)\b""", RegexOption.IGNORE_CASE)
    private val RESTRICTED = Regex("""\b(nc|nd)\b""", RegexOption.IGNORE_CASE)

    fun accepts(rights: SourceRights, license: String?): Boolean {
        val text = license?.trim().orEmpty()
        return rights == SourceRights.LICENCA_ABERTA &&
            ACCEPTED.containsMatchIn(text) &&
            !RESTRICTED.containsMatchIn(text)
    }
}
