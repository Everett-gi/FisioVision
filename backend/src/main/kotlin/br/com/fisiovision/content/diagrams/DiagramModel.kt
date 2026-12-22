package br.com.fisiovision.content.diagrams

import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.questions.QuestionState

enum class DiagramKind { MAPA, LINHA_DO_TEMPO }

/** Grupo do nó: dá a cor e o nome na legenda. A cor nunca vem sozinha, o nome do grupo aparece junto. */
enum class NodeGroup { CONCEITO, ESTRUTURA, NERVO, FUNCAO, AVALIACAO, TECNICA, OUTRO }

enum class DiagramOrigin { MANUAL, FICHA }

data class MapNode(
    val id: String = "",
    val label: String,
    val group: NodeGroup = NodeGroup.CONCEITO,
    val note: String? = null,
    val conceptId: String? = null,
    val refs: List<QuestionRef> = emptyList(),
)

/**
 * Ligação entre dois nós. `label` diz o que ela significa ("inerva", "é parte de"). `tree` põe a ligação
 * na hierarquia (pai e filho); sem ela, é relação cruzada, que é afirmação e precisa de fonte.
 */
data class MapEdge(
    val id: String = "",
    val from: String,
    val to: String,
    val label: String,
    val tree: Boolean = true,
    val refs: List<QuestionRef> = emptyList(),
)

/** Em que a linha do tempo conta: ano do calendário, ou tempo desde um ponto de partida ([DiagramBody.since]). */
enum class TimelineUnit { ANO, MES, SEMANA, DIA }

/** Evento: início (e fim, se for período) na unidade da linha, rótulo da data como a fonte escreve, e a fonte. */
data class TimelineEvent(
    val id: String = "",
    val start: Int,
    val end: Int? = null,
    val label: String? = null,
    val title: String,
    val description: String? = null,
    val group: String? = null,
    val milestone: Boolean = false,
    val refs: List<QuestionRef> = emptyList(),
)

data class DiagramBody(
    val root: String? = null,
    val nodes: List<MapNode> = emptyList(),
    val edges: List<MapEdge> = emptyList(),
    val events: List<TimelineEvent> = emptyList(),
    val unit: TimelineUnit = TimelineUnit.ANO,
    /** A partir de quando conta, como "dia da cirurgia". Só para unidade que não é o ano do calendário. */
    val since: String? = null,
)

data class DiagramDraft(val title: String, val description: String?, val taxonomyId: String?, val body: DiagramBody)

data class DiagramVersionView(
    val number: Int,
    val state: QuestionState,
    val title: String,
    val description: String?,
    val taxonomyId: String?,
    val body: DiagramBody,
    val updatedAt: String,
    val publishedAt: String?,
    val problems: List<String>,
)

data class DiagramAdminView(
    val id: String,
    val kind: DiagramKind,
    val origin: DiagramOrigin,
    val archived: Boolean,
    val open: DiagramVersionView?,
    val published: DiagramVersionView?,
)

data class DiagramSummary(
    val id: String,
    val kind: DiagramKind,
    val origin: DiagramOrigin,
    val title: String,
    val state: QuestionState,
    val number: Int,
    val publishedNumber: Int?,
    val archived: Boolean,
    val ready: Boolean,
    val updatedAt: String,
)

/** O que quem estuda vê: só a versão publicada. */
data class PublishedDiagram(
    val id: String,
    val kind: DiagramKind,
    val title: String,
    val description: String?,
    val regionId: String?,
    val taxonomyId: String?,
    val number: Int,
    val publishedAt: String,
    val body: DiagramBody,
)

data class DiagramGenerationReport(val created: Int, val updated: Int, val unchanged: Int, val withoutFichas: Int)

internal object DiagramRules {
    const val MAX_NODES = 200
    const val MAX_EVENTS = 300
    const val MAX_LABEL = 200
    const val MAX_EDGE_LABEL = 120
    const val MAX_NOTE = 1_000
    const val MAX_SINCE = 120
    const val MIN_YEAR = -10_000
    const val MAX_YEAR = 3_000

    private fun String?.clean(max: Int) = this?.trim()?.take(max)?.ifEmpty { null }

    /** Corta espaço e tamanho e dá identificador a quem veio sem. O tipo decide qual parte fica. */
    fun clean(kind: DiagramKind, body: DiagramBody): DiagramBody = when (kind) {
        DiagramKind.MAPA -> {
            val nodes = body.nodes.take(MAX_NODES).mapIndexed { i, n ->
                n.copy(
                    id = n.id.trim().ifEmpty { "n${i + 1}" }.take(40),
                    label = n.label.trim().take(MAX_LABEL),
                    note = n.note.clean(MAX_NOTE),
                    refs = n.refs.distinct(),
                )
            }.distinctBy { it.id }
            val edges = body.edges.take(MAX_NODES * 2).mapIndexed { i, e ->
                e.copy(
                    id = e.id.trim().ifEmpty {
                        "e${i + 1}"
                    }.take(40),
                    label = e.label.trim().take(MAX_EDGE_LABEL),
                    refs = e.refs.distinct(),
                )
            }.distinctBy { it.id }
            DiagramBody(
                root = body.root?.trim()?.ifEmpty {
                    null
                } ?: nodes.firstOrNull()?.id,
                nodes = nodes,
                edges = edges,
            )
        }

        DiagramKind.LINHA_DO_TEMPO -> DiagramBody(
            events = body.events.take(MAX_EVENTS).mapIndexed { i, e ->
                e.copy(
                    id = e.id.trim().ifEmpty { "t${i + 1}" }.take(40),
                    start = e.start.coerceIn(MIN_YEAR, MAX_YEAR),
                    end = e.end?.coerceIn(MIN_YEAR, MAX_YEAR),
                    label = e.label.clean(60),
                    title = e.title.trim().take(MAX_LABEL),
                    description = e.description.clean(MAX_NOTE),
                    group = e.group.clean(60),
                    refs = e.refs.distinct(),
                )
            }.distinctBy { it.id }.sortedWith(compareBy({ it.start }, { it.end ?: it.start })),
            unit = body.unit,
            since = body.since.clean(MAX_SINCE).takeIf { body.unit != TimelineUnit.ANO },
        )
    }

    /** O que falta para ir ao ar, em frases para o dono. */
    fun problems(kind: DiagramKind, body: DiagramBody): List<String> = when (kind) {
        DiagramKind.MAPA -> mapProblems(body)

        DiagramKind.LINHA_DO_TEMPO -> buildList {
            if (body.events.isEmpty()) add("Crie pelo menos um evento.")
            // "Semana 6" sem dizer de quê leva a erro na clínica.
            if (body.unit != TimelineUnit.ANO && body.since == null) add("Diga a partir de quando a linha conta.")
            body.events.forEach { e ->
                val name = e.title.ifBlank { "sem título" }
                if (e.title.isBlank()) add("Há evento sem título.")
                if (e.end != null && e.end < e.start) add("O evento \"$name\" termina antes de começar.")
                if (e.refs.isEmpty()) add("O evento \"$name\" precisa de fonte e página.")
            }
        }.distinct()
    }

    private fun mapProblems(body: DiagramBody): List<String> = buildList {
        val nodes = body.nodes.associateBy { it.id }
        if (nodes.isEmpty()) {
            add("Crie pelo menos um nó.")
            return@buildList
        }
        if (body.root == null || body.root !in nodes) add("Escolha o nó central.")
        if (body.nodes.any { it.label.isBlank() }) add("Há nó sem nome.")
        body.nodes.filter {
            it.note != null && it.refs.isEmpty()
        }.forEach { add("A nota de \"${it.label}\" precisa de fonte e página.") }
        val name = { id: String -> nodes[id]?.label ?: id }
        body.edges.forEach { e ->
            if (e.from !in nodes || e.to !in nodes) add("Há ligação com uma ponta que não existe.")
            if (e.from == e.to) add("Há ligação de \"${name(e.from)}\" com ele mesmo.")
            if (e.label.isBlank()) {
                add(
                    "Toda ligação precisa dizer o que significa: falta em \"${name(e.from)}\" → \"${name(e.to)}\".",
                )
            }
            if (!e.tree && e.refs.isEmpty()) {
                add("A relação \"${name(e.from)}\" ${e.label} \"${name(e.to)}\" precisa de fonte e página.")
            }
        }
        val parents = body.edges.filter { it.tree }.groupBy { it.to }
        parents.filter { it.value.size > 1 }.keys.forEach { add("\"${name(it)}\" está em dois lugares da hierarquia.") }
        if (body.root != null && body.root in parents) add("O nó central não pode ter pai na hierarquia.")
        val children = body.edges.filter { it.tree }.groupBy({ it.from }) { it.to }
        val reached = mutableSetOf<String>()
        val queue = ArrayDeque(listOfNotNull(body.root))
        while (queue.isNotEmpty()) {
            val next = queue.removeFirst()
            if (reached.add(next)) queue.addAll(children[next].orEmpty())
        }
        body.nodes.filter {
            it.id !in reached
        }.forEach { add("\"${it.label.ifBlank { it.id }}\" não está ligado ao nó central pela hierarquia.") }
    }.distinct()

    fun refs(body: DiagramBody): List<QuestionRef> =
        body.nodes.flatMap { it.refs } + body.edges.flatMap { it.refs } + body.events.flatMap { it.refs }
}
