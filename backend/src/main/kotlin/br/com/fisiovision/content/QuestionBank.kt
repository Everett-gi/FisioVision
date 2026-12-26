package br.com.fisiovision.content

enum class QuestionType { ESCOLHA_UNICA, ESCOLHA_MULTIPLA, VERDADEIRO_FALSO, ORDENACAO, ASSOCIACAO, RESPOSTA_CURTA }

enum class Difficulty { FACIL, MEDIA, DIFICIL }

/**
 * Alternativa. Em ordenação, a lista de alternativas já vem na ordem certa e `correct` não conta.
 * `explanation` diz por que a alternativa está certa ou errada, quando quem escreveu explicou.
 */
data class Choice(val key: String = "", val text: String, val correct: Boolean = false, val explanation: String? = null)

/** Par da associação: a coluna da esquerda liga à da direita da mesma linha. */
data class MatchPair(val key: String = "", val left: String, val right: String)

/**
 * O texto e o gabarito de uma versão. Cada tipo usa uma parte:
 * escolha única e múltipla, `choices` com `correct`; verdadeiro ou falso, `statementTrue`;
 * ordenação, `choices` na ordem certa; associação, `pairs`; resposta curta, `accepted`.
 */
data class QuestionBody(
    val stem: String,
    val choices: List<Choice> = emptyList(),
    val pairs: List<MatchPair> = emptyList(),
    val statementTrue: Boolean? = null,
    val accepted: List<String> = emptyList(),
    val explanation: String? = null,
)

/** Fonte e página que sustentam uma afirmação: questão, mapa, caso ou protocolo. */
data class QuestionRef(val sourceId: String, val pageStart: Int, val pageEnd: Int)

/** Uma versão publicada (ou já usada em tentativa) de questão, com o que o módulo de avaliação precisa. */
data class BankQuestion(
    val id: String,
    val number: Int,
    val type: QuestionType,
    val body: QuestionBody,
    val conceptId: String?,
    val structure: StructureName?,
    val regionId: String?,
    /** Nós da taxonomia abaixo da região, do mais específico ao mais geral. */
    val topicIds: List<String>,
    val difficulty: Difficulty?,
    val sources: List<CardSource>,
)

data class QuestionFilter(
    /** Uma região, ou [NO_REGION] para o que vale para o corpo todo, como planos e eixos. */
    val regionId: String? = null,
    val topicId: String? = null,
    val type: QuestionType? = null,
    val difficulty: Difficulty? = null,
    val sourceId: String? = null,
    /** Só as questões de uma estrutura do laboratório. */
    val conceptId: String? = null,
) {
    companion object {
        const val NO_REGION = "sem-regiao"
    }
}

/** Simulado publicado: título, tempo e a lista de questões na ordem do dono. */
data class QuizPlan(
    val id: String,
    val title: String,
    val description: String?,
    val timeLimitMin: Int?,
    val questionIds: List<String>,
)

/**
 * O que o módulo de avaliação lê do banco de questões. Só sai versão publicada para começar tentativa;
 * a versão usada numa tentativa continua legível depois, para mostrar e corrigir com o mesmo gabarito.
 */
interface QuestionBank {
    fun published(filter: QuestionFilter): List<BankQuestion>

    fun published(ids: Collection<String>): List<BankQuestion>

    fun versions(keys: Collection<Pair<String, Int>>): Map<Pair<String, Int>, BankQuestion>

    /**
     * Igual a [versions], mas só o que já esteve no ar. Para chave que vem de fora, como a tentativa feita sem internet:
     * com [versions], quem pedisse o número de um rascunho leria a questão antes da hora.
     */
    fun released(keys: Collection<Pair<String, Int>>): Map<Pair<String, Int>, BankQuestion>

    fun publishedQuizzes(): List<QuizPlan>

    fun publishedQuiz(id: String): QuizPlan?
}
