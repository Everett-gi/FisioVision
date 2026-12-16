package br.com.fisiovision.content.questions

import br.com.fisiovision.content.StructureName
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.TAXONOMY_NODE
import org.jooq.DSLContext

/** Nome e lugar na taxonomia de cada estrutura, lidos de uma vez para uma consulta. */
internal class Concepts(db: DSLContext, ids: Collection<String>) {
    private val rows = if (ids.isEmpty()) {
        emptyMap()
    } else {
        db.select(
            ANATOMY_CONCEPT.ID,
            ANATOMY_CONCEPT.NAME_PT,
            ANATOMY_CONCEPT.NAME_LA,
            ANATOMY_CONCEPT.NAME_EN,
            ANATOMY_CONCEPT.REGION_ID,
        ).from(ANATOMY_CONCEPT).where(ANATOMY_CONCEPT.ID.`in`(ids.toSet())).fetch().associateBy {
            it[ANATOMY_CONCEPT.ID]!!
        }
    }

    // A taxonomia muda pela administração; são poucas dezenas de nós.
    private val parents = db.select(TAXONOMY_NODE.ID, TAXONOMY_NODE.PARENT_ID).from(TAXONOMY_NODE).fetch()
        .associate { it[TAXONOMY_NODE.ID]!! to it[TAXONOMY_NODE.PARENT_ID] }

    fun exists(id: String) = id in rows

    /** Português só com citação; senão latim; senão inglês. */
    fun name(id: String): StructureName {
        val row = rows[id] ?: return StructureName(id, "en")
        return when {
            row[ANATOMY_CONCEPT.NAME_PT] != null -> StructureName(row[ANATOMY_CONCEPT.NAME_PT]!!, "pt-BR")
            row[ANATOMY_CONCEPT.NAME_LA] != null -> StructureName(row[ANATOMY_CONCEPT.NAME_LA]!!, "la")
            else -> StructureName(row[ANATOMY_CONCEPT.NAME_EN]!!, "en")
        }
    }

    /** Do nó mais específico até a região. */
    fun chain(node: String?): List<String> = if (node == null ||
        node !in parents
    ) {
        emptyList()
    } else {
        generateSequence(node) { parents[it] }.take(MAX_DEPTH).toList()
    }

    fun place(conceptId: String?): String? = conceptId?.let { rows[it]?.get(ANATOMY_CONCEPT.REGION_ID) }

    fun taxonomyExists(id: String) = id in parents

    private companion object {
        const val MAX_DEPTH = 10
    }
}
