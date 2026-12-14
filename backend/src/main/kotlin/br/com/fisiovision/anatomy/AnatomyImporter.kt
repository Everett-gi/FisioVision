package br.com.fisiovision.anatomy

import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_MODEL
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_STRUCTURE
import org.jooq.DSLContext
import org.jooq.impl.DSL.excluded
import org.jooq.impl.DSL.`when`
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/** Carrega o catálogo 3D. Vem depois das fontes e da taxonomia, que ele referencia. */
@Component
@Order(2)
class AnatomyImporter(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    @Transactional
    override fun run(args: ApplicationArguments) {
        val catalog = json.readValue<Catalog>(properties.contentDir.resolve("anatomia/catalogo.json").toFile())
        catalog.models.forEachIndexed(::upsertModel)
        catalog.concepts.forEach { concept ->
            upsertConcept(concept)
            concept.structures.forEach { upsertStructure(concept.id, it) }
        }
        log.info("Catálogo 3D carregado: {} modelos, {} conceitos", catalog.models.size, catalog.concepts.size)
    }

    private fun upsertModel(index: Int, model: ModelEntry) {
        val values = db.newRecord(ANATOMY_MODEL).apply {
            id = model.id
            name = model.name
            fileName = model.file
            sha256 = model.sha256
            byteSize = model.bytes
            sourceId = model.source
            position = index
        }
        db.insertInto(ANATOMY_MODEL).set(values).onConflict(ANATOMY_MODEL.ID).doUpdate().set(values).execute()
    }

    private fun upsertConcept(concept: ConceptEntry) {
        val t = ANATOMY_CONCEPT
        // Nome já revisado por gente não volta para "em revisão" por causa de uma reimportação.
        val unreviewed = t.NAME_PT_STATE.isNull.or(t.NAME_PT_STATE.`in`("RASCUNHO", "EM_REVISAO"))
        db.insertInto(t)
            .set(t.ID, concept.id)
            .set(t.NAME_LA, concept.la)
            .set(t.NAME_EN, concept.en)
            .set(t.REGION_ID, concept.region)
            .set(t.NAME_PT, concept.pt?.name)
            .set(t.NAME_PT_SOURCE, concept.pt?.source)
            .set(t.NAME_PT_PAGE, concept.pt?.page)
            .set(t.NAME_PT_STATE, concept.pt?.let { "EM_REVISAO" })
            .onConflict(t.ID).doUpdate()
            .set(t.NAME_LA, excluded(t.NAME_LA))
            .set(t.NAME_EN, excluded(t.NAME_EN))
            .set(t.REGION_ID, excluded(t.REGION_ID))
            .set(t.NAME_PT, `when`(unreviewed, excluded(t.NAME_PT)).otherwise(t.NAME_PT))
            .set(t.NAME_PT_SOURCE, `when`(unreviewed, excluded(t.NAME_PT_SOURCE)).otherwise(t.NAME_PT_SOURCE))
            .set(t.NAME_PT_PAGE, `when`(unreviewed, excluded(t.NAME_PT_PAGE)).otherwise(t.NAME_PT_PAGE))
            .set(t.NAME_PT_STATE, `when`(unreviewed, excluded(t.NAME_PT_STATE)).otherwise(t.NAME_PT_STATE))
            .execute()
    }

    private fun upsertStructure(conceptId: String, entry: StructureEntry) {
        val values = db.newRecord(ANATOMY_STRUCTURE).apply {
            id = entry.id
            this.conceptId = conceptId
            modelId = entry.model
            nodeName = entry.node
            side = entry.side
        }
        db.insertInto(ANATOMY_STRUCTURE).set(values).onConflict(ANATOMY_STRUCTURE.ID).doUpdate().set(values).execute()
    }

    private data class Catalog(val models: List<ModelEntry>, val concepts: List<ConceptEntry>)

    private data class ModelEntry(
        val id: String,
        val name: String,
        val file: String,
        val sha256: String,
        val bytes: Int,
        val source: String,
    )

    private data class ConceptEntry(
        val id: String,
        val la: String?,
        val en: String,
        val pt: PortugueseName?,
        val region: String?,
        val structures: List<StructureEntry>,
    )

    private data class PortugueseName(val name: String, val source: String, val page: Int)

    private data class StructureEntry(val id: String, val model: String, val node: String, val side: String)
}
