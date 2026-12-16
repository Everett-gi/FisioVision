package br.com.fisiovision.assessment

import br.com.fisiovision.content.QuestionBody
import br.com.fisiovision.content.QuestionText
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.content.QuestionType.ASSOCIACAO
import br.com.fisiovision.content.QuestionType.ESCOLHA_MULTIPLA
import br.com.fisiovision.content.QuestionType.ESCOLHA_UNICA
import br.com.fisiovision.content.QuestionType.ORDENACAO
import br.com.fisiovision.content.QuestionType.RESPOSTA_CURTA
import br.com.fisiovision.content.QuestionType.VERDADEIRO_FALSO

/**
 * A resposta de quem estuda. Cada tipo usa uma parte: escolha única, uma chave em `choices`; múltipla,
 * as marcadas; ordenação, todas as chaves na ordem escolhida; verdadeiro ou falso, `truth`; associação,
 * chave da esquerda para chave da direita em `matches`; resposta curta, `text`.
 */
data class Response(
    val choices: List<String>? = null,
    val truth: Boolean? = null,
    val matches: Map<String, String>? = null,
    val text: String? = null,
)

/** Correção pelo gabarito da versão. Sem nota parcial: a questão está certa ou errada inteira. */
object Grader {
    const val MAX_TEXT = 200

    /** Mantém só a parte que o tipo usa, em forma fixa, e recusa chave que a questão não tem. */
    fun canonical(type: QuestionType, body: QuestionBody, response: Response): Response? {
        val keys = body.choices.map { it.key }
        return when (type) {
            ESCOLHA_UNICA -> response.choices?.singleOrNull()?.takeIf {
                it in keys
            }?.let { Response(choices = listOf(it)) }

            ESCOLHA_MULTIPLA -> response.choices?.distinct()?.takeIf { it.isNotEmpty() && keys.containsAll(it) }
                ?.let { Response(choices = it.sorted()) }

            ORDENACAO -> response.choices?.takeIf { it.size == keys.size && it.toSet() == keys.toSet() }
                ?.let { Response(choices = it) }

            VERDADEIRO_FALSO -> response.truth?.let { Response(truth = it) }

            ASSOCIACAO -> {
                val lefts = body.pairs.map { it.key }.toSet()
                response.matches?.takeIf {
                    it.isNotEmpty() && lefts.containsAll(it.keys) && lefts.containsAll(it.values)
                }
                    ?.let { Response(matches = it.toSortedMap()) }
            }

            RESPOSTA_CURTA -> response.text?.trim()?.takeIf { it.isNotEmpty() && it.length <= MAX_TEXT }
                ?.let { Response(text = it) }
        }
    }

    fun correct(type: QuestionType, body: QuestionBody, response: Response): Boolean = when (type) {
        ESCOLHA_UNICA, ESCOLHA_MULTIPLA ->
            response.choices.orEmpty().toSet() == body.choices.filter { it.correct }.map { it.key }.toSet()

        ORDENACAO -> response.choices == body.choices.map { it.key }

        VERDADEIRO_FALSO -> response.truth != null && response.truth == body.statementTrue

        // Na associação, cada linha liga à própria direita: a chave da esquerda é a mesma da direita certa.
        ASSOCIACAO -> body.pairs.isNotEmpty() && body.pairs.all { response.matches?.get(it.key) == it.key }

        RESPOSTA_CURTA ->
            response.text != null &&
                QuestionText.normalize(response.text) in body.accepted.map(QuestionText::normalize)
    }
}
