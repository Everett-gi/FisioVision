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

/** Só o dono (ADMIN) cuida do conteúdo. Aluno vê só o que ele publicou. */
class EditorialFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "frase comprida de teste"
    private val base = "/api/v1/admin/content"

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun MockHttpServletResponse.code() = body()["code"]?.asString()

    private fun reference(field: String, page: Int) =
        mapOf("field" to field, "sourceId" to "demo-superior", "pageStart" to page, "pageEnd" to page)

    @Test
    fun `rascunho só vai ao ar com fonte em cada campo, e a versão nova não tira a antiga do ar antes da hora`() {
        val owner = owner()
        val concept = "muscles--braquial"
        db.forgetFicha(concept)

        val id = owner.post("$base/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        val draft = mapOf(
            "fields" to mapOf("origem" to "face anterior do úmero (texto de teste)"),
            "references" to emptyList<Any>(),
        )
        assertThat(owner.put("$base/items/$id/draft", draft).status).isEqualTo(200)
        assertThat(owner.post("$base/items/$id/publish").code()).isEqualTo("SEM_FONTE")
        assertThat(newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").status).isEqualTo(404)

        owner.put("$base/items/$id/draft", draft + ("references" to listOf(reference("origem", 38))))
        assertThat(owner.post("$base/items/$id/publish").status).isEqualTo(204)

        val published = newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").body()
        assertThat(published["number"].asInt()).isEqualTo(1)
        assertThat(published["fields"]["origem"].asString()).startsWith("face anterior")
        assertThat(published["references"][0]["pageStart"].asInt()).isEqualTo(38)
        assertThat(published.toString()).doesNotContain("Admin")
        val listed = {
            newBrowser(mvc, json).get("/api/v1/content/fichas").body().filter {
                it["conceptId"].asString() ==
                    concept
            }
        }
        assertThat(published["type"].asString()).isEqualTo("MUSCULO")
        assertThat(published["aiCheckedOn"].isNull).isTrue()
        // A lista leva só o que o laboratório precisa; o texto inteiro vem quando a ficha abre.
        assertThat(listed().single().propertyNames().toList()).containsExactlyInAnyOrder("conceptId", "fields")
        assertThat(listed().single()["fields"]).isEqualTo(published["fields"])

        owner.post("$base/items/$id/revision")
        owner.put(
            "$base/items/$id/draft",
            mapOf(
                "fields" to mapOf("origem" to "versão dois"),
                "references" to listOf(reference("origem", 38)),
            ),
        )
        assertThat(
            newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").body()["fields"]["origem"].asString(),
        ).startsWith("face anterior")
        owner.post("$base/items/$id/publish")
        assertThat(newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").body()["number"].asInt()).isEqualTo(2)
        assertThat(
            db.fetchValue("select state from content_version where item_id = ? and number = 1", id),
        ).isEqualTo("ARQUIVADO")

        val frozen =
            runCatching { db.execute("update content_version set payload = '{}' where item_id = ? and number = 2", id) }
        assertThat(frozen.exceptionOrNull()).hasMessageContaining("Versao fora de rascunho nao muda")

        assertThat(owner.post("$base/items/$id/archive").status).isEqualTo(204)
        assertThat(newBrowser(mvc, json).get("/api/v1/content/fichas/$concept").status).isEqualTo(404)
        assertThat(listed()).isEmpty()
    }

    @Test
    fun `página citada precisa existir na fonte`() {
        val owner = owner()
        val concept = "muscles--deltoide"
        db.forgetFicha(concept)
        val id = owner.post("$base/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        val response = owner.put(
            "$base/items/$id/draft",
            mapOf(
                "fields" to mapOf("acao" to "teste"),
                "references" to listOf(reference("acao", 999)),
            ),
        )
        assertThat(response.code()).isEqualTo("PAGINA_INVALIDA")
    }

    @Test
    fun `cada tipo de estrutura tem os seus campos`() {
        val owner = owner()
        val concept = "nerves--femoral-nerve"
        db.forgetFicha(concept)
        val item = owner.post("$base/fichas", mapOf("conceptId" to concept)).body()
        assertThat(item["type"].asString()).isEqualTo("NERVO")
        assertThat(item["fieldKeys"].toList().map { it.asString() })
            .containsExactly("pratica", "sai", "passa", "move", "sente", "lesao")
        fun save(field: String) = owner.put(
            "$base/items/${item["id"].asString()}/draft",
            mapOf("fields" to mapOf(field to "teste"), "references" to listOf(reference(field, 5))),
        )
        assertThat(save("origem").code()).isEqualTo("CAMPO_DESCONHECIDO")
        assertThat(save("sente").status).isEqualTo(200)
    }

    @Test
    fun `aluno não vê rascunho nem mexe em conteúdo`() {
        val student = newBrowser(mvc, json).apply {
            register("Aluna", "a-${UUID.randomUUID()}@exemplo.test", password, mailbox)
        }
        assertThat(student.get("$base/items").status).isEqualTo(403)
        assertThat(student.post("$base/fichas", mapOf("conceptId" to "muscles--deltoide")).status).isEqualTo(403)
    }

    @Test
    fun `papéis de professor e revisor não existem mais`() {
        assertThat(db.fetchValues("select id from role order by id")).containsExactly("ADMIN", "ALUNO")
    }
}
