package br.com.fisiovision.assessment

import br.com.fisiovision.content.Choice
import br.com.fisiovision.content.MatchPair
import br.com.fisiovision.content.QuestionBody
import br.com.fisiovision.content.QuestionType
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/** Correção de cada tipo, com textos de teste. */
class GraderTest {
    private val choices = listOf(
        Choice("c1", "primeira de teste", correct = true),
        Choice("c2", "segunda de teste"),
        Choice("c3", "terceira de teste", correct = true),
    )

    private fun grade(type: QuestionType, body: QuestionBody, response: Response): Boolean? =
        Grader.canonical(type, body, response)?.let { Grader.correct(type, body, it) }

    @Test
    fun `escolha única aceita uma chave da questão e confere com o gabarito`() {
        val body = QuestionBody("enunciado de teste", choices.map { it.copy(correct = it.key == "c2") })
        assertThat(grade(QuestionType.ESCOLHA_UNICA, body, Response(choices = listOf("c2")))).isTrue()
        assertThat(grade(QuestionType.ESCOLHA_UNICA, body, Response(choices = listOf("c1")))).isFalse()
        assertThat(Grader.canonical(QuestionType.ESCOLHA_UNICA, body, Response(choices = listOf("c1", "c2")))).isNull()
        assertThat(Grader.canonical(QuestionType.ESCOLHA_UNICA, body, Response(choices = listOf("c9")))).isNull()
    }

    @Test
    fun `múltipla só acerta com todas as certas e nenhuma errada`() {
        val body = QuestionBody("enunciado de teste", choices)
        assertThat(grade(QuestionType.ESCOLHA_MULTIPLA, body, Response(choices = listOf("c3", "c1")))).isTrue()
        assertThat(grade(QuestionType.ESCOLHA_MULTIPLA, body, Response(choices = listOf("c1")))).isFalse()
        assertThat(grade(QuestionType.ESCOLHA_MULTIPLA, body, Response(choices = listOf("c1", "c2", "c3")))).isFalse()
        // A forma fixa ordena: a mesma marcação em outra ordem é a mesma resposta.
        assertThat(Grader.canonical(QuestionType.ESCOLHA_MULTIPLA, body, Response(choices = listOf("c3", "c1"))))
            .isEqualTo(Grader.canonical(QuestionType.ESCOLHA_MULTIPLA, body, Response(choices = listOf("c1", "c3"))))
    }

    @Test
    fun `verdadeiro ou falso, ordenação e associação`() {
        val statement = QuestionBody("afirmação de teste", statementTrue = false)
        assertThat(grade(QuestionType.VERDADEIRO_FALSO, statement, Response(truth = false))).isTrue()
        assertThat(grade(QuestionType.VERDADEIRO_FALSO, statement, Response(truth = true))).isFalse()

        val order = QuestionBody("ordene os itens de teste", choices)
        assertThat(grade(QuestionType.ORDENACAO, order, Response(choices = listOf("c1", "c2", "c3")))).isTrue()
        assertThat(grade(QuestionType.ORDENACAO, order, Response(choices = listOf("c2", "c1", "c3")))).isFalse()
        assertThat(Grader.canonical(QuestionType.ORDENACAO, order, Response(choices = listOf("c1", "c2")))).isNull()

        val pairs =
            QuestionBody(
                "ligue os pares de teste",
                pairs = listOf(MatchPair("p1", "a", "1"), MatchPair("p2", "b", "2")),
            )
        assertThat(
            grade(QuestionType.ASSOCIACAO, pairs, Response(matches = mapOf("p1" to "p1", "p2" to "p2"))),
        ).isTrue()
        assertThat(
            grade(QuestionType.ASSOCIACAO, pairs, Response(matches = mapOf("p1" to "p2", "p2" to "p1"))),
        ).isFalse()
        assertThat(grade(QuestionType.ASSOCIACAO, pairs, Response(matches = mapOf("p1" to "p1")))).isFalse()
        assertThat(Grader.canonical(QuestionType.ASSOCIACAO, pairs, Response(matches = mapOf("p1" to "p9")))).isNull()
    }

    @Test
    fun `resposta curta ignora acento, caixa e pontuação, e nada mais`() {
        val body = QuestionBody("pergunta de teste", accepted = listOf("Nervo Fictício", "ramo de teste"))
        assertThat(grade(QuestionType.RESPOSTA_CURTA, body, Response(text = "  nervo ficticio. "))).isTrue()
        assertThat(grade(QuestionType.RESPOSTA_CURTA, body, Response(text = "RAMO DE TESTE"))).isTrue()
        assertThat(grade(QuestionType.RESPOSTA_CURTA, body, Response(text = "nervo"))).isFalse()
        assertThat(Grader.canonical(QuestionType.RESPOSTA_CURTA, body, Response(text = "x".repeat(201)))).isNull()
    }
}
