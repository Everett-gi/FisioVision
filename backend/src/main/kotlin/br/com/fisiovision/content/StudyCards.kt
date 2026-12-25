package br.com.fisiovision.content

/**
 * Campo da ficha que vira cartão. Ficam de fora os que não têm resposta curta (por onde passa, ramos, partes) e os que
 * não têm pergunta própria (observação, na fisioterapia).
 */
enum class CardField(val key: String, val question: String) {
    ORIGEM("origem", "Qual é a origem?"),
    INSERCAO("insercao", "Qual é a inserção?"),
    ACAO("acao", "Qual é a ação?"),
    INERVACAO("inervacao", "Qual é a inervação?"),
    SAI("sai", "De onde sai?"),
    MOVE("move", "O que move?"),
    SENTE("sente", "O que sente?"),
    LESAO("lesao", "O que acontece na lesão?"),
    VEM("vem", "De onde vem?"),
    IRRIGA("irriga", "O que irriga?"),
    ONDE("onde", "Onde fica?"),
    FUNCAO("funcao", "Qual é a função?"),
    UNE("une", "O que une?"),
    LIMITA("limita", "O que limita ou segura?"),
    ARTICULA("articula", "Com quem se articula?"),
    DRENA("drena", "O que drena?"),
    MANDA("manda", "Para onde manda a linfa?"),
    PRODUZ("produz", "O que produz?"),
    ENVOLVE("envolve", "O que envolve ou protege?"),
    LIMITES("limites", "Quais são os limites?"),
    EMBAIXO("embaixo", "O que há embaixo?"),
    ;

    companion object {
        /** Os campos de músculo: só eles geram questão sozinhos. Nos outros tipos, duas fichas dizem quase o mesmo. */
        val QUIZZED = listOf(ORIGEM, INSERCAO, ACAO, INERVACAO)

        fun of(key: String) = entries.first { it.key == key }
    }
}

data class CardSource(val sourceId: String, val title: String, val pageStart: Int, val pageEnd: Int)

/** Nome da estrutura como o laboratório mostra: português só com citação; senão latim; senão inglês. */
data class StructureName(val text: String, val lang: String)

/**
 * Um cartão publicado, pronto para estudo. A resposta e as fontes são as da ficha publicada agora.
 * `regionId` é uma das quatro regiões; `systemId`, o sistema do corpo; `topicIds`, os nós da taxonomia abaixo dela, se houver.
 */
data class StudyCard(
    val id: String,
    val conceptId: String,
    val structure: StructureName,
    val regionId: String?,
    val systemId: String?,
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
