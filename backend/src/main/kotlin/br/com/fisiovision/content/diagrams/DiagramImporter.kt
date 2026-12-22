package br.com.fisiovision.content.diagrams

import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.content.shipped.ShippedRef
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/** Traz os mapas mentais de `content/mapas` como rascunho, com a página em cada ligação e em cada nota. */
@Component
@Order(6)
class DiagramImporter(
    private val diagrams: DiagramService,
    private val shipped: ShippedDrafts,
    private val json: JsonMapper,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val files = shipped.files("mapas").flatMap { json.readValue<List<MapFile>>(it) }
        val created = shipped.importOnce("MAPA", files, MapFile::id) {
            diagrams.importDraft(it.id, DiagramKind.MAPA, it.draft())
            true
        }
        if (created > 0) log.info("Mapas novos à espera da sua conferência: {}", created)
    }

    /** O primeiro nó é o central. */
    private data class MapFile(
        val id: String,
        val title: String,
        val description: String?,
        val taxonomyId: String?,
        val nodes: List<NodeFile>,
        val edges: List<EdgeFile>,
    ) {
        fun draft() = DiagramDraft(
            title,
            description,
            taxonomyId,
            DiagramBody(nodes.first().id, nodes.map(NodeFile::node), edges.map(EdgeFile::edge)),
        )
    }

    private data class NodeFile(
        val id: String,
        val label: String,
        val group: NodeGroup,
        val note: String?,
        val conceptId: String?,
        val refs: List<ShippedRef> = emptyList(),
    ) {
        fun node() = MapNode(id, label, group, note, conceptId, refs.map(::reference))
    }

    private data class EdgeFile(
        val from: String,
        val to: String,
        val label: String,
        val tree: Boolean = true,
        val refs: List<ShippedRef> = emptyList(),
    ) {
        fun edge() = MapEdge(from = from, to = to, label = label, tree = tree, refs = refs.map(::reference))
    }

    private companion object {
        fun reference(ref: ShippedRef) = QuestionRef(ref.source, ref.page, ref.to)
    }
}
