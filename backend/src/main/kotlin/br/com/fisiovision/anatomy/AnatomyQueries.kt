package br.com.fisiovision.anatomy

import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_MODEL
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
                available = Files.isRegularFile(fileOf(it.fileName)),
            )
        }
        val structures = db.selectFrom(ANATOMY_STRUCTURE).orderBy(ANATOMY_STRUCTURE.ID).fetch().groupBy(
            { it.conceptId },
            { AnatomyStructureView(it.id, it.modelId, it.nodeName, Side.valueOf(it.side)) },
        )
        val concepts = db.selectFrom(ANATOMY_CONCEPT).orderBy(ANATOMY_CONCEPT.ID).fetch { row ->
            AnatomyConceptView(
                id = row.id,
                latinName = row.nameLa,
                englishName = row.nameEn,
                portugueseName = row.namePt?.let {
                    CitedName(it, row.namePtSource!!, row.namePtPage!!, EditorialState.valueOf(row.namePtState!!))
                },
                regionId = row.regionId,
                structures = structures[row.id].orEmpty(),
            )
        }
        return AnatomyCatalogView(models, concepts)
    }

    /** O nome do arquivo vem do banco, nunca da URL: não há como pedir um caminho fora da pasta. */
    fun modelFile(id: String, version: String): Path? =
        db.selectFrom(ANATOMY_MODEL).where(ANATOMY_MODEL.ID.eq(id)).fetchOne()
            ?.takeIf { it.sha256.take(VERSION_LENGTH) == version }
            ?.let { fileOf(it.fileName) }
            ?.takeIf(Files::isRegularFile)

    private fun fileOf(name: String): Path = properties.mediaDir.resolve("anatomia").resolve(name)

    private companion object {
        const val VERSION_LENGTH = 12
    }
}

data class AnatomyCatalogView(val models: List<AnatomyModelView>, val concepts: List<AnatomyConceptView>)

/** `available = false` quando o arquivo do modelo não foi baixado; o laboratório mostra só a lista. */
data class AnatomyModelView(
    val id: String,
    val name: String,
    val version: String,
    val byteSize: Int,
    val sourceId: String,
    val available: Boolean,
)

data class AnatomyConceptView(
    val id: String,
    val latinName: String?,
    val englishName: String,
    val portugueseName: CitedName?,
    val regionId: String?,
    val structures: List<AnatomyStructureView>,
)

data class CitedName(val name: String, val sourceId: String, val page: Int, val state: EditorialState)

data class AnatomyStructureView(val id: String, val modelId: String, val nodeName: String, val side: Side)

enum class Side { ESQUERDO, DIREITO, MEDIANO }

enum class EditorialState { RASCUNHO, EM_REVISAO, APROVADO, PUBLICADO, ARQUIVADO }
