package br.com.fisiovision.content

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.Browser
import br.com.fisiovision.identity.newBrowser
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

class EditorialFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "frase comprida de teste"

    private fun person(roles: List<String>): Browser {
        val admin = newBrowser(mvc, json)
        if (admin.login("primeira-admin@exemplo.test", password).status != 204) {
            admin.register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
        if (roles == listOf("ADMIN")) return admin
        val browser = newBrowser(mvc, json).apply {
            register("Pessoa", "p-${UUID.randomUUID()}@exemplo.test", password, mailbox)
        }
        admin.put("/api/v1/admin/users/${browser.me()["id"]}/roles", mapOf("roles" to roles))
        browser.post("/api/v1/auth/refresh")
        return browser
    }

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun MockHttpServletResponse.code() = body()["code"]?.asString()

    @Test
    fun `do rascunho à publicação, com fonte em cada campo e duas pessoas`() {
        val teacher = person(listOf("PROFESSOR"))
        val reviewer = person(listOf("ADMIN"))
        val concept = "muscles--braquial"
        db.execute("delete from content_item where concept_id = ?", concept)

        val item = teacher.post("/api/v1/editorial/fichas", mapOf("conceptId" to concept)).body()
        val id = item["id"].asString()
        val draft = mapOf(
            "fields" to mapOf("origem" to "face anterior do úmero (texto de teste)"),
            "references" to emptyList<Any>(),
        )
        assertThat(teacher.put("/api/v1/editorial/items/$id/draft", draft).status).isEqualTo(200)
        assertThat(teacher.post("/api/v1/editorial/items/$id/submit").code()).isEqualTo("SEM_FONTE")

        val sourced =
            draft +
                (
                    "references" to
                        listOf(
                            mapOf(
                                "field" to "origem",
                                "sourceId" to "aula-6-morfofisiologia",
                                "pageStart" to 38,
                                "pageEnd" to 38,
                            ),
                        )
                    )
        teacher.put("/api/v1/editorial/items/$id/draft", sourced)
        assertThat(teacher.post("/api/v1/editorial/items/$id/submit").status).isEqualTo(204)
        assertThat(teacher.post("/api/v1/editorial/items/$id/approve").status).isEqualTo(403)
        assertThat(newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").status).isEqualTo(404)

        assertThat(
            reviewer.post("/api/v1/editorial/items/$id/send-back", mapOf("note" to "")).code(),
        ).isEqualTo("MOTIVO_FALTANDO")
        assertThat(reviewer.post("/api/v1/editorial/items/$id/approve").status).isEqualTo(204)
        assertThat(reviewer.post("/api/v1/editorial/items/$id/publish").status).isEqualTo(204)

        val published = newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").body()
        assertThat(published["number"].asInt()).isEqualTo(1)
        assertThat(published["fields"]["origem"].asString()).startsWith("face anterior")
        assertThat(published["references"][0]["pageStart"].asInt()).isEqualTo(38)
        assertThat(published.toString()).doesNotContain("Pessoa").doesNotContain("Admin")

        // Nova versão: a publicada continua no ar até a outra ser publicada.
        teacher.post("/api/v1/editorial/items/$id/revision")
        teacher.put("/api/v1/editorial/items/$id/draft", sourced + ("fields" to mapOf("origem" to "versão dois")))
        assertThat(
            newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").body()["fields"]["origem"].asString(),
        ).startsWith("face anterior")
        teacher.post("/api/v1/editorial/items/$id/submit")
        reviewer.post("/api/v1/editorial/items/$id/approve")
        reviewer.post("/api/v1/editorial/items/$id/publish")
        assertThat(newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").body()["number"].asInt()).isEqualTo(2)
        assertThat(
            db.fetchValue("select state from content_version where item_id = ? and number = 1", id),
        ).isEqualTo("ARQUIVADO")

        val frozen =
            runCatching { db.execute("update content_version set payload = '{}' where item_id = ? and number = 2", id) }
        assertThat(frozen.exceptionOrNull()).hasMessageContaining("Versao fora de rascunho nao muda")
    }

    @Test
    fun `quem escreveu não aprova, nem sendo administrador`() {
        val admin = person(listOf("ADMIN"))
        val concept = "muscles--supinador"
        db.execute("delete from content_item where concept_id = ?", concept)
        val id = admin.post("/api/v1/editorial/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        admin.put(
            "/api/v1/editorial/items/$id/draft",
            mapOf(
                "fields" to mapOf("acao" to "teste"),
                "references" to
                    listOf(
                        mapOf(
                            "field" to "acao",
                            "sourceId" to "aula-6-morfofisiologia",
                            "pageStart" to 54,
                            "pageEnd" to 54,
                        ),
                    ),
            ),
        )
        admin.post("/api/v1/editorial/items/$id/submit")
        val response = admin.post("/api/v1/editorial/items/$id/approve")
        assertThat(response.status).isEqualTo(403)
        assertThat(response.code()).isEqualTo("AUTOR_NAO_APROVA")
    }

    @Test
    fun `página citada precisa existir na fonte`() {
        val teacher = person(listOf("PROFESSOR"))
        val concept = "muscles--deltoide"
        db.execute("delete from content_item where concept_id = ?", concept)
        val id = teacher.post("/api/v1/editorial/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        val response = teacher.put(
            "/api/v1/editorial/items/$id/draft",
            mapOf(
                "fields" to mapOf("acao" to "teste"),
                "references" to
                    listOf(
                        mapOf(
                            "field" to "acao",
                            "sourceId" to "aula-6-morfofisiologia",
                            "pageStart" to 999,
                            "pageEnd" to 999,
                        ),
                    ),
            ),
        )
        assertThat(response.code()).isEqualTo("PAGINA_INVALIDA")
    }

    @Test
    fun `aluno não vê rascunho nem fila`() {
        val student = newBrowser(mvc, json).apply {
            register("Aluna", "a-${UUID.randomUUID()}@exemplo.test", password, mailbox)
        }
        assertThat(student.get("/api/v1/editorial/items").status).isEqualTo(403)
    }
}
