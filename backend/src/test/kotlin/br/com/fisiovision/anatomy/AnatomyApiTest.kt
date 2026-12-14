package br.com.fisiovision.anatomy

import br.com.fisiovision.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.get
import java.nio.file.Files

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
        assertThat(pectoral.portugueseName!!.sourceId).isEqualTo("aula-6-morfofisiologia")
        assertThat(pectoral.portugueseName.page).isEqualTo(2)
        assertThat(pectoral.portugueseName.state).isEqualTo(EditorialState.EM_REVISAO)
    }

    @Test
    fun `todo osso do modelo pertence a uma região`() {
        val bones = queries.catalog().concepts.filter { c -> c.structures.any { it.modelId == "skeleton" } }
        assertThat(bones).hasSizeGreaterThan(150).allMatch { it.regionId != null }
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
    fun `modelo só é servido na versão atual e some sem derrubar o catálogo`() {
        val model = queries.catalog().models.first { it.id == "skeleton" }
        val url = "/api/v1/anatomy/models/skeleton/${model.version}.glb"
        assertThat(model.available).isFalse()
        mvc.get(url).andExpect {
            status { isNotFound() }
            jsonPath("$.code") { value("MODELO_INDISPONIVEL") }
        }

        val file = Files.createDirectories(workDir.resolve("media/anatomia")).resolve("skeleton.glb")
        Files.writeString(file, "glTF")
        try {
            mvc.get(url).andExpect {
                status { isOk() }
                header { string("Cache-Control", "max-age=31536000, public, immutable") }
                content { contentType("model/gltf-binary") }
            }
            mvc.get("/api/v1/anatomy/models/skeleton/000000000000.glb").andExpect { status { isNotFound() } }
        } finally {
            Files.delete(file)
        }
    }
}
