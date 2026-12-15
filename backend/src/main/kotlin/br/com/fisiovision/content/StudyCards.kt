package br.com.fisiovision.content

/** Campo da ficha que vira cartão. A observação fica de fora: não tem pergunta própria. */
enum class CardField(val key: String, val question: String) {
    ORIGEM("origem", "Qual é a origem?"),
    INSERCAO("insercao", "Qual é a inserção?"),
    ACAO("acao", "Qual é a ação?"),
    INERVACAO("inervacao", "Qual é a inervação?"),
    ;

    companion object {
        fun of(key: String) = entries.first { it.key == key }
    }
}

data class CardSource(val sourceId: String, val title: String, val pageStart: Int, val pageEnd: Int)

/** Nome da estrutura como o laboratório mostra: português só com citação; senão latim; senão inglês. */
data class StructureName(val text: String, val lang: String)

/**
 * Um cartão publicado, pronto para estudo. A resposta e as fontes são as da ficha publicada agora.
 * `regionId` é uma das quatro regiões; `topicIds`, os nós da taxonomia abaixo dela, se houver.
 */
data class StudyCard(
    val id: String,
    val conceptId: String,
    val structure: StructureName,
    val regionId: String?,
    val topicIds: List<String>,
    val field: CardField,
    val question: String,
    val answer: String,
    val sources: List<CardSource>,
    val contentRevision: Int,
)

/**
 * O que o módulo de estudo pode ler do conteúdo. Só entra cartão publicado de ficha publicada, com
 * o campo preenchido e citado; se a ficha sair do ar ou perder o campo, o cartão some junto.
 */
interface StudyCards {
    fun published(): List<StudyCard>

    fun published(id: String): StudyCard?
}
