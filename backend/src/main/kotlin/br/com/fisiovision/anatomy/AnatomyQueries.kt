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
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.file.Files
import java.nio.file.Path

@Service
@Transactional(readOnly = true)
class AnatomyQueries(private val db: DSLContext, private val properties: FisioVisionProperties) {
    fun catalog(): AnatomyCatalogView {
        val models = db.selectFrom(ANATOMY_MODEL).orderBy(ANATOMY_MODEL.POSITION).fetch {
            AnatomyModelView(
                id = it.id,
                name = it.name,
                version = it.sha256.take(VERSION_LENGTH),
                byteSize = it.byteSize,
                sourceId = it.sourceId,
                light = it.lightSha256?.let { sum -> LightModel(sum.take(VERSION_LENGTH), it.lightByteSize!!) },
                available = Files.isRegularFile(fileOf(it.fileName)),
            )
        }
        val structures = db.selectFrom(ANATOMY_STRUCTURE).orderBy(ANATOMY_STRUCTURE.ID).fetch().groupBy(
            { it.conceptId },
            { AnatomyStructureView(it.id, it.modelId, Side.valueOf(it.side)) },
        )
        val landmarks = db.selectFrom(ANATOMY_LANDMARK).orderBy(ANATOMY_LANDMARK.POSITION).fetch().groupBy(
            { it.conceptId },
            {
                LandmarkView(
                    it.id,
                    it.name,
                    it.nameSource,
                    it.namePage,
                    point(it.x, it.y, it.z),
                    point(it.viewX, it.viewY, it.viewZ),
                )
            },
        )
        val others = db.selectFrom(ANATOMY_OTHER_NAME).orderBy(ANATOMY_OTHER_NAME.NAME).fetch()
            .groupBy({ it.conceptId }, { it.name })
        val areas = db.selectFrom(ANATOMY_CONCEPT_AREA).orderBy(ANATOMY_CONCEPT_AREA.POSITION).fetch()
            .groupBy({ it.conceptId }, { it.area })
        // Conceito sem malha é o que saiu do modelo ou virou parte de outro: não há o que mostrar dele.
        val concepts = db.selectFrom(ANATOMY_CONCEPT).orderBy(ANATOMY_CONCEPT.ID).fetch().mapNotNull { row ->
            val parts = structures[row.id] ?: return@mapNotNull null
            AnatomyConceptView(
                id = row.id,
                latinName = row.nameLa,
                englishName = row.nameEn,
                portugueseName = row.namePt?.let {
                    CitedName(it, row.namePtSource!!, row.namePtPage!!, EditorialState.valueOf(row.namePtState!!))
                },
                otherNames = others[row.id].orEmpty(),
                regionId = row.regionId,
                areas = areas[row.id].orEmpty(),
                modelSourceId = row.modelSource,
                structures = parts,
                landmarks = landmarks[row.id].orEmpty(),
            )
        }
        val attachments = db.selectFrom(ANATOMY_ATTACHMENT).orderBy(ANATOMY_ATTACHMENT.ID).fetch {
            AttachmentView(it.id, it.muscleId, it.boneId, Side.valueOf(it.side), Point(it.x, it.y, it.z))
        }
        return AnatomyCatalogView(models, concepts, attachments)
    }

    /** O nome do arquivo vem do banco, nunca da URL: não há como pedir um caminho fora da pasta. */
    fun modelFile(id: String, version: String): Path? =
        db.selectFrom(ANATOMY_MODEL).where(ANATOMY_MODEL.ID.eq(id)).fetchOne()
            ?.let { listOf(it.sha256 to it.fileName, it.lightSha256 to it.lightFileName) }
            ?.firstOrNull { (sum, _) -> sum?.take(VERSION_LENGTH) == version }
            ?.let { (_, name) -> fileOf(name!!) }
            ?.takeIf(Files::isRegularFile)

    private fun point(x: Double?, y: Double?, z: Double?) =
        if (x == null || y == null || z == null) null else Point(x, y, z)

    /** Os modelos vêm junto com o conteúdo do app. */
    private fun fileOf(name: String): Path = properties.contentDir.resolve("anatomia/modelos").resolve(name)

    private companion object {
        const val VERSION_LENGTH = 12
    }
}

data class AnatomyCatalogView(
    val models: List<AnatomyModelView>,
    val concepts: List<AnatomyConceptView>,
    val attachments: List<AttachmentView>,
)

/** `available = false` quando o arquivo do modelo não está no servidor; o laboratório mostra só a lista. */
data class AnatomyModelView(
    val id: String,
    val name: String,
    val version: String,
    val byteSize: Int,
    val sourceId: String,
    val light: LightModel?,
    val available: Boolean,
)

/** O mesmo modelo com menos triângulos. */
data class LightModel(val version: String, val byteSize: Int)

data class AnatomyConceptView(
    val id: String,
    val latinName: String?,
    val englishName: String,
    val portugueseName: CitedName?,
    /** Outros nomes de uso corrente, só para a busca e para os links nos textos. */
    val otherNames: List<String>,
    val regionId: String?,
    /** Partes do corpo em que a estrutura aparece no estudo por região, da principal para as outras. */
    val areas: List<String>,
    /** Fonte da peça 3D, quando não é a do modelo inteiro. */
    val modelSourceId: String?,
    val structures: List<AnatomyStructureView>,
    /** Acidentes ósseos, na ordem da terminologia. */
    val landmarks: List<LandmarkView>,
)

/** `at` é o ponto no modelo e `view` a direção de onde ele se vê; nulos quando o modelo não marca o acidente. */
data class LandmarkView(
    val id: String,
    val name: String,
    val sourceId: String,
    val page: Int,
    val at: Point?,
    val view: Point?,
)

data class Point(val x: Double, val y: Double, val z: Double)

data class CitedName(val name: String, val sourceId: String, val page: Int, val state: EditorialState)

/** O id da estrutura é o nome do nó dela no arquivo do modelo. */
data class AnatomyStructureView(val id: String, val modelId: String, val side: Side)

/** Lugar em que um músculo se prende num osso. O id é o do nó da área no modelo de fixações. */
data class AttachmentView(val id: String, val muscleId: String, val boneId: String, val side: Side, val at: Point)

enum class Side { ESQUERDO, DIREITO, MEDIANO }

enum class EditorialState { RASCUNHO, EM_REVISAO, APROVADO, PUBLICADO, ARQUIVADO }
