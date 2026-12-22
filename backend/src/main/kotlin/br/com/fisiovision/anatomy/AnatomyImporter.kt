package br.com.fisiovision.anatomy

import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_ATTACHMENT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT_AREA
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_LANDMARK
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_MODEL
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_OTHER_NAME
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
        // Ninguém edita isto no app: o catálogo manda, inclusive no que saiu dele.
        listOf(ANATOMY_LANDMARK, ANATOMY_OTHER_NAME, ANATOMY_CONCEPT_AREA, ANATOMY_ATTACHMENT)
            .forEach { db.deleteFrom(it).execute() }
        catalog.concepts.forEach { concept ->
            upsertConcept(concept)
            concept.structures.forEach { upsertStructure(concept.id, it) }
            concept.others.forEach { insertOtherName(concept.id, it) }
            concept.areas.forEachIndexed { index, area -> insertArea(concept.id, index, area) }
            concept.landmarks.forEachIndexed { index, landmark -> insertLandmark(concept.id, index, landmark) }
        }
        catalog.attachments.forEach { entry -> entry.muscles.forEach { insertAttachment(it, entry) } }
        // O conceito que perdeu as malhas fica no banco, porque ficha ou questão pode apontar para ele.
        db.deleteFrom(ANATOMY_STRUCTURE)
            .where(ANATOMY_STRUCTURE.ID.notIn(catalog.concepts.flatMap { it.structures }.map { it.id })).execute()
        db.deleteFrom(ANATOMY_MODEL).where(ANATOMY_MODEL.ID.notIn(catalog.models.map { it.id })).execute()
        log.info("Catálogo 3D carregado: {} modelos, {} conceitos", catalog.models.size, catalog.concepts.size)
    }

    private fun upsertModel(index: Int, model: ModelEntry) {
        val values = db.newRecord(ANATOMY_MODEL).apply {
            id = model.id
            name = model.name
            fileName = model.file
            sha256 = model.sha256
            byteSize = model.bytes
            lightFileName = model.light.file
            lightSha256 = model.light.sha256
            lightByteSize = model.light.bytes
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
            .set(t.MODEL_SOURCE, concept.modelSource)
            .set(t.NAME_PT, concept.pt?.name)
            .set(t.NAME_PT_SOURCE, concept.pt?.source)
            .set(t.NAME_PT_PAGE, concept.pt?.page)
            .set(t.NAME_PT_STATE, concept.pt?.let { "EM_REVISAO" })
            .onConflict(t.ID).doUpdate()
            .set(t.NAME_LA, excluded(t.NAME_LA))
            .set(t.NAME_EN, excluded(t.NAME_EN))
            .set(t.REGION_ID, excluded(t.REGION_ID))
            .set(t.MODEL_SOURCE, excluded(t.MODEL_SOURCE))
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
            nodeName = entry.id
            side = entry.side
        }
        db.insertInto(ANATOMY_STRUCTURE).set(values).onConflict(ANATOMY_STRUCTURE.ID).doUpdate().set(values).execute()
    }

    private fun insertOtherName(conceptId: String, name: String) {
        db.insertInto(ANATOMY_OTHER_NAME)
            .set(ANATOMY_OTHER_NAME.CONCEPT_ID, conceptId).set(ANATOMY_OTHER_NAME.NAME, name).execute()
    }

    private fun insertArea(conceptId: String, index: Int, area: String) {
        db.newRecord(ANATOMY_CONCEPT_AREA).apply {
            this.conceptId = conceptId
            this.area = area
            position = index
        }.store()
    }

    private fun insertAttachment(muscle: String, entry: AttachmentEntry) {
        db.newRecord(ANATOMY_ATTACHMENT).apply {
            id = entry.id
            muscleId = muscle
            boneId = entry.bone
            side = entry.side
            x = entry.at[0]
            y = entry.at[1]
            z = entry.at[2]
        }.store()
    }

    private fun insertLandmark(conceptId: String, index: Int, entry: LandmarkEntry) {
        db.newRecord(ANATOMY_LANDMARK).apply {
            id = entry.id
            this.conceptId = conceptId
            name = entry.name
            nameSource = entry.source
            namePage = entry.page
            position = index
            x = entry.at?.get(0)
            y = entry.at?.get(1)
            z = entry.at?.get(2)
            viewX = entry.view?.get(0)
            viewY = entry.view?.get(1)
            viewZ = entry.view?.get(2)
        }.store()
    }

    private data class Catalog(
        val models: List<ModelEntry>,
        val concepts: List<ConceptEntry>,
        val attachments: List<AttachmentEntry>,
    )

    private data class ModelEntry(
        val id: String,
        val name: String,
        val file: String,
        val sha256: String,
        val bytes: Int,
        val source: String,
        val light: FileEntry,
    )

    private data class FileEntry(val file: String, val sha256: String, val bytes: Int)

    private data class ConceptEntry(
        val id: String,
        val la: String?,
        val en: String,
        val pt: PortugueseName?,
        val others: List<String>,
        val region: String?,
        val areas: List<String>,
        val structures: List<StructureEntry>,
        val landmarks: List<LandmarkEntry>,
        val modelSource: String?,
    )

    private data class PortugueseName(val name: String, val source: String, val page: Int)

    private data class StructureEntry(val id: String, val model: String, val side: String)

    private data class AttachmentEntry(
        val id: String,
        val muscles: List<String>,
        val bone: String,
        val side: String,
        val at: List<Double>,
    )

    private data class LandmarkEntry(
        val id: String,
        val name: String,
        val source: String,
        val page: Int,
        val at: List<Double>?,
        val view: List<Double>?,
    )
}
