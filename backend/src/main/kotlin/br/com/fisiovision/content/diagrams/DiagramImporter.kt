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

/** Traz como rascunho os mapas mentais de `content/mapas` e as linhas do tempo de `content/linhas-do-tempo`. */
@Component
@Order(6)
class DiagramImporter(
    private val diagrams: DiagramService,
    private val shipped: ShippedDrafts,
    private val json: JsonMapper,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val maps = shipped.files("mapas").flatMap { json.readValue<List<MapFile>>(it) }
        val newMaps = shipped.importOnce("MAPA", maps, MapFile::id) {
            diagrams.importDraft(it.id, DiagramKind.MAPA, it.draft())
            true
        }
        if (newMaps > 0) log.info("Mapas novos à espera da sua conferência: {}", newMaps)

        val timelines = shipped.files("linhas-do-tempo").flatMap { json.readValue<List<TimelineFile>>(it) }
        val newTimelines = shipped.importOnce("LINHA_DO_TEMPO", timelines, TimelineFile::id) {
            diagrams.importDraft(it.id, DiagramKind.LINHA_DO_TEMPO, it.draft())
            true
        }
        if (newTimelines > 0) log.info("Linhas do tempo novas à espera da sua conferência: {}", newTimelines)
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

    private data class TimelineFile(
        val id: String,
        val title: String,
        val description: String?,
        val taxonomyId: String?,
        val unit: TimelineUnit,
        val since: String?,
        val events: List<EventFile>,
    ) {
        fun draft() = DiagramDraft(
            title,
            description,
            taxonomyId,
            DiagramBody(events = events.map(EventFile::event), unit = unit, since = since),
        )
    }

    private data class EventFile(
        val start: Int,
        val end: Int?,
        val label: String?,
        val title: String,
        val description: String?,
        val group: String?,
        val milestone: Boolean = false,
        val refs: List<ShippedRef> = emptyList(),
    ) {
        fun event() = TimelineEvent(
            start = start,
            end = end,
            label = label,
            title = title,
            description = description,
            group = group,
            milestone = milestone,
            refs = refs.map(::reference),
        )
    }

    private companion object {
        fun reference(ref: ShippedRef) = QuestionRef(ref.source, ref.page, ref.to)
    }
}
