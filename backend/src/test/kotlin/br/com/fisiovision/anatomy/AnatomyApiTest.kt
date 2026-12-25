package br.com.fisiovision.anatomy

import br.com.fisiovision.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get

class AnatomyApiTest(
    private val mvc: MockMvc,
    private val db: DSLContext,
    private val queries: AnatomyQueries,
    private val importer: AnatomyImporter,
) : IntegrationTest() {
    @Test
    fun `músculo com várias malhas é um conceito só, com nome citado`() {
        val pectoral = queries.catalog().concepts.single { it.portugueseName?.name == "Peitoral maior" }
        assertThat(pectoral.structures).hasSize(6) // três partes, dois lados
        assertThat(pectoral.portugueseName!!.sourceId).isEqualTo("z-anatomy-ta2")
        assertThat(pectoral.portugueseName.page).isEqualTo(2301)
        assertThat(pectoral.portugueseName.state).isEqualTo(EditorialState.EM_REVISAO)
    }

    /** Sem região, o filtro do laboratório esconde a estrutura: foi assim que as articulações sumiram. */
    @Test
    fun `toda estrutura do modelo pertence a uma região`() {
        val concepts = queries.catalog().concepts
        assertThat(concepts).hasSizeGreaterThan(1700).allMatch { it.regionId != null && it.areas.isNotEmpty() }
        listOf("esqueletico", "muscular", "articular", "nervoso", "cardiovascular").forEach { system ->
            val regions = concepts.filter { c -> c.structures.any { it.modelId == system } }.map { it.regionId }
            assertThat(regions.toSet()).`as`(system).hasSize(4)
        }
    }

    @Test
    fun `ligamento em partes é um conceito só e atende pelo outro nome`() {
        val tibial = queries.catalog().concepts.single { it.portugueseName?.name == "Ligamento colateral tibial" }
        assertThat(tibial.structures).hasSize(4) // superficial e profunda, dois lados
        assertThat(tibial.otherNames).containsExactly("Ligamento colateral medial")
        assertThat(tibial.regionId).isEqualTo("membros-inferiores")
    }

    @Test
    fun `osso traz os acidentes, cada um com fonte e lugar`() {
        val concepts = queries.catalog().concepts.associateBy { it.id }
        val trochanter = concepts.getValue("skeleton--femur").landmarks.single { it.name == "Trocanter maior" }
        assertThat(trochanter.sourceId).isEqualTo("z-anatomy-ta2")
        assertThat(trochanter.page).isEqualTo(1364)
        assertThat(concepts.values.flatMap { it.landmarks }).allMatch { it.at != null && it.view != null }

        val maxilla = concepts.getValue("skeleton--maxilla").landmarks
        assertThat(maxilla.map { it.name }).contains("Forame infraorbital", "Processo zigomático da maxila")
    }

    @Test
    fun `só fica sem acidente o osso a que a terminologia não dá nenhum`() {
        val without = queries.catalog().concepts
            .filter { c -> c.structures.any { it.modelId == "esqueletico" } && c.landmarks.isEmpty() }
            .map { it.id.removePrefix("skeleton--") }
            .filterNot { it.startsWith("costal-cartilage-of-") }
        assertThat(without).containsExactlyInAnyOrder(
            "capitate-bone", "lunate-bone", "triquetrum-bone", "pisiform-bone", "trapezoid-bone",
            "medial-cuneiform-bone", "intermediate-cuneiform-bone", "lateral-cuneiform-bone",
            "sesamoid-bones-of-foot", "xiphoid-process",
        )
    }

    @Test
    fun `todo nome em português foi conferido com a lista da fonte`() {
        val names = queries.catalog().concepts.mapNotNull { it.portugueseName }
        assertThat(names).hasSizeGreaterThan(1800).allMatch { it.state == EditorialState.APROVADO }
    }

    @Test
    fun `o que saiu do catálogo some do laboratório e o conceito fica no banco`() {
        db.execute("insert into anatomy_concept (id, name_en) values ('joints--antigo', 'Old')")
        db.execute(
            "insert into anatomy_structure (id, concept_id, model_id, node_name, side) " +
                "values ('joints--antigo', 'joints--antigo', 'articular', 'Old', 'MEDIANO')",
        )
        try {
            importer.run(DefaultApplicationArguments())
            assertThat(queries.catalog().concepts).noneMatch { it.id == "joints--antigo" }
            assertThat(db.fetchValue("select count(*) from anatomy_concept where id = 'joints--antigo'")).isEqualTo(1)
        } finally {
            db.execute("delete from anatomy_concept where id = 'joints--antigo'")
        }
    }

    @Test
    fun `nome em português sem página é recusado pelo banco`() {
        assertThatThrownBy {
            db.execute("update anatomy_concept set name_pt_page = null where id = 'skeleton--humerus'")
        }.hasMessageContaining("CHECK")
    }

    @Test
    fun `reimportar não duplica nem desfaz revisão humana`() {
        val before = queries.catalog().concepts.size
        db.execute(
            "update anatomy_concept set name_pt = 'Úmero revisado', name_pt_state = 'APROVADO' where id = 'skeleton--humerus'",
        )
        try {
            importer.run(DefaultApplicationArguments())
            val concepts = queries.catalog().concepts
            assertThat(concepts).hasSize(before)
            assertThat(
                concepts.single {
                    it.id == "skeleton--humerus"
                }.portugueseName!!.name,
            ).isEqualTo("Úmero revisado")
        } finally {
            db.execute("update anatomy_concept set name_pt_state = 'EM_REVISAO' where id = 'skeleton--humerus'")
            importer.run(DefaultApplicationArguments())
        }
    }

    @Test
    fun `todo sistema tem o arquivo dele, normal e leve, e só na versão atual`() {
        val catalog = queries.catalog()
        val systems = catalog.concepts.flatMap { c -> c.structures.map { it.modelId } }.toSet()
        assertThat(catalog.models.map { it.id }).containsAll(systems)
        assertThat(catalog.models).allMatch { it.available && it.light!!.byteSize < it.byteSize }

        val bones = catalog.models.single { it.id == "esqueletico" }
        listOf(
            bones.version to bones.byteSize,
            bones.light!!.version to bones.light.byteSize,
        ).forEach { (version, size) ->
            val response = mvc.get("/api/v1/anatomy/models/esqueletico/$version.glb").andExpect {
                status { isOk() }
                header { string("Cache-Control", "max-age=31536000, public, immutable") }
                content { contentType("model/gltf-binary") }
            }.andReturn().response
            assertThat(response.contentAsByteArray).hasSize(size)
        }
        mvc.get("/api/v1/anatomy/models/esqueletico/000000000000.glb").andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("MODELO_INDISPONIVEL") }
        }
    }

    @Test
    fun `músculo sabe em que ossos se prende, e a peça de outra fonte diz de onde veio`() {
        val catalog = queries.catalog()
        val deltoid = catalog.attachments.filter { it.muscleId == "muscles--deltoide" }.map { it.boneId }.toSet()
        assertThat(deltoid).containsExactlyInAnyOrder("skeleton--clavicle", "skeleton--scapula", "skeleton--humerus")
        assertThat(
            catalog.concepts.single {
                it.id == "atlas--utero"
            }.modelSourceId,
        ).isEqualTo("atlas-anatomico-modelos")
    }
}
