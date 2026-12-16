package br.com.fisiovision.content.questions

import br.com.fisiovision.content.CardField
import br.com.fisiovision.content.Choice
import br.com.fisiovision.content.Difficulty
import br.com.fisiovision.content.MatchPair
import br.com.fisiovision.content.QuestionBody
import br.com.fisiovision.content.QuestionText
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.content.QuestionType.ASSOCIACAO
import br.com.fisiovision.content.QuestionType.ESCOLHA_MULTIPLA
import br.com.fisiovision.content.QuestionType.ESCOLHA_UNICA
import br.com.fisiovision.content.QuestionType.ORDENACAO
import br.com.fisiovision.content.QuestionType.RESPOSTA_CURTA
import br.com.fisiovision.content.QuestionType.VERDADEIRO_FALSO
import br.com.fisiovision.content.StructureName

enum class QuestionState { RASCUNHO, PUBLICADO, ARQUIVADO }

/** MANUAL: escrita pelo dono. FICHA: gerada de um campo de ficha publicada. */
enum class QuestionOrigin { MANUAL, FICHA }

data class QuestionRef(val sourceId: String, val pageStart: Int, val pageEnd: Int)

/** O que o formulário de edição envia. As chaves das alternativas são renumeradas no servidor. */
data class QuestionDraft(
    val type: QuestionType,
    val body: QuestionBody,
    val conceptId: String?,
    val taxonomyId: String?,
    val difficulty: Difficulty?,
    val references: List<QuestionRef>,
)

data class QuestionVersionView(
    val number: Int,
    val state: QuestionState,
    val type: QuestionType,
    val body: QuestionBody,
    val conceptId: String?,
    val taxonomyId: String?,
    val difficulty: Difficulty?,
    val references: List<QuestionRef>,
    val updatedAt: String,
    val publishedAt: String?,
    /** O que impede publicar. Vazio: pode ir ao ar. */
    val problems: List<String>,
)

data class QuestionAdminView(
    val id: String,
    val origin: QuestionOrigin,
    val conceptId: String?,
    val structure: StructureName?,
    val field: CardField?,
    val archived: Boolean,
    val open: QuestionVersionView?,
    val published: QuestionVersionView?,
    /** Quantas tentativas já usaram alguma versão desta questão. */
    val attempts: Int,
)

data class QuestionSummary(
    val id: String,
    val origin: QuestionOrigin,
    val type: QuestionType,
    val stem: String,
    val conceptId: String?,
    val structure: StructureName?,
    val state: QuestionState,
    val number: Int,
    val publishedNumber: Int?,
    val updatedAt: String,
    val archived: Boolean,
    /** Rascunho que já pode ir ao ar. */
    val ready: Boolean,
)

data class QuestionGenerationReport(val created: Int, val existing: Int, val withoutAlternatives: Int)

/** Gravado em `question_version.payload`. `basis` diz de que fichas veio a questão gerada. */
internal data class StoredQuestion(val body: QuestionBody, val basis: List<Basis> = emptyList())

internal data class Basis(val itemId: String, val conceptId: String, val field: String, val number: Int)

internal object QuestionRules {
    const val MAX_STEM = 2_000
    const val MAX_TEXT = 2_000
    const val MAX_EXPLANATION = 1_000
    const val MAX_ITEMS = 10
    const val MAX_ACCEPTED_LENGTH = 200

    private val withChoices = setOf(ESCOLHA_UNICA, ESCOLHA_MULTIPLA, ORDENACAO)

    /** Corta espaço, limita tamanho, numera as chaves pela posição e apaga o que o tipo não usa. */
    fun clean(type: QuestionType, body: QuestionBody): QuestionBody {
        fun String?.note() = this?.trim()?.take(MAX_EXPLANATION)?.ifEmpty { null }
        return QuestionBody(
            stem = body.stem.trim().take(MAX_STEM),
            choices = if (type in withChoices) {
                body.choices.take(MAX_ITEMS).mapIndexed { i, choice ->
                    Choice(
                        "c${i + 1}",
                        choice.text.trim().take(MAX_TEXT),
                        choice.correct && type != ORDENACAO,
                        choice.explanation.note(),
                    )
                }
            } else {
                emptyList()
            },
            pairs = if (type == ASSOCIACAO) {
                body.pairs.take(MAX_ITEMS).mapIndexed { i, pair ->
                    MatchPair("p${i + 1}", pair.left.trim().take(MAX_TEXT), pair.right.trim().take(MAX_TEXT))
                }
            } else {
                emptyList()
            },
            statementTrue = body.statementTrue.takeIf { type == VERDADEIRO_FALSO },
            accepted = if (type == RESPOSTA_CURTA) {
                body.accepted.map { it.trim().take(MAX_ACCEPTED_LENGTH) }.filter(String::isNotEmpty)
                    .distinctBy(QuestionText::normalize).take(MAX_ITEMS)
            } else {
                emptyList()
            },
            explanation = body.explanation.note(),
        )
    }

    /** O que falta para a questão ir ao ar, em frases para o dono. */
    fun problems(type: QuestionType, body: QuestionBody, references: List<QuestionRef>): List<String> {
        val problems = mutableListOf<String>()
        if (body.stem.isBlank()) problems += "Escreva o enunciado."
        when (type) {
            ESCOLHA_UNICA, ESCOLHA_MULTIPLA, ORDENACAO -> {
                val noun = if (type == ORDENACAO) "itens" else "alternativas"
                if (body.choices.size < 2) problems += "Escreva pelo menos dois $noun."
                if (body.choices.any { it.text.isBlank() }) problems += "Há $noun sem texto."
                if (repeated(body.choices.map { it.text })) problems += "Há $noun repetidos."
                val right = body.choices.count { it.correct }
                if (type == ESCOLHA_UNICA && right != 1) problems += "Marque exatamente uma alternativa certa."
                if (type == ESCOLHA_MULTIPLA && right < 1) problems += "Marque pelo menos uma alternativa certa."
            }

            VERDADEIRO_FALSO -> if (body.statementTrue == null) {
                problems += "Diga se a afirmação é verdadeira ou falsa."
            }

            ASSOCIACAO -> {
                if (body.pairs.size < 2) problems += "Escreva pelo menos dois pares."
                if (body.pairs.any { it.left.isBlank() || it.right.isBlank() }) problems += "Há par sem um dos lados."
                if (repeated(body.pairs.map { it.left }) || repeated(body.pairs.map { it.right })) {
                    problems += "Há texto repetido numa das colunas."
                }
            }

            RESPOSTA_CURTA -> if (body.accepted.isEmpty()) problems += "Escreva pelo menos uma resposta aceita."
        }
        if (references.isEmpty()) problems += "Cite fonte e página."
        return problems
    }

    private fun repeated(texts: List<String>) =
        texts.filter(String::isNotBlank).map(QuestionText::normalize).let { it.size != it.toSet().size }
}

/** Duas respostas de ficha parecidas demais não podem ser alternativa uma da outra: as duas pareceriam certas. */
internal object Similarity {
    private val stopWords =
        setOf("de", "do", "da", "dos", "das", "e", "o", "a", "os", "as", "em", "no", "na", "com", "para", "por", "ao")

    fun similar(a: String, b: String): Boolean {
        val x = QuestionText.normalize(a)
        val y = QuestionText.normalize(b)
        if (x == y || x.contains(y) || y.contains(x)) return true
        val tx = tokens(x)
        val ty = tokens(y)
        if (tx.isEmpty() || ty.isEmpty()) return false
        return (tx intersect ty).size.toDouble() / (tx union ty).size >= THRESHOLD
    }

    private fun tokens(text: String) = text.split(' ').filter { it.length > 1 && it !in stopWords }.toSet()

    private const val THRESHOLD = 0.5
}
