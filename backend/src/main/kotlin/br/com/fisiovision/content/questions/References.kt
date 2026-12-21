package br.com.fisiovision.content.questions

import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.platform.web.RuleException

/** Fonte cadastrada e página que existe nela. Fonte sem PDF enviado não tem total de páginas para comparar. */
internal fun EditorialStore.checkReference(reference: QuestionRef) {
    if (!sourceExists(reference.sourceId)) {
        throw RuleException("FONTE_DESCONHECIDA", "A fonte ${reference.sourceId} não está no acervo.")
    }
    if (reference.pageStart < 1 || reference.pageEnd < reference.pageStart) {
        throw RuleException(
            "PAGINA_INVALIDA",
            "Página inicial precisa ser 1 ou mais, e a final não pode vir antes dela.",
        )
    }
    sourcePageCount(reference.sourceId)?.takeIf { reference.pageEnd > it }?.let {
        throw RuleException("PAGINA_INVALIDA", "A fonte ${reference.sourceId} tem $it páginas.")
    }
}
