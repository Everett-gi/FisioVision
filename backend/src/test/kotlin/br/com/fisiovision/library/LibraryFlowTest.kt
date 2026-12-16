package br.com.fisiovision.library

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.Browser
import br.com.fisiovision.identity.newBrowser
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.io.ByteArrayOutputStream
import java.util.UUID

/** Leitura no app e marcações. O PDF é gerado aqui; nenhum material de terceiro entra no teste. */
class LibraryFlowTest(private val mvc: MockMvc, private val json: JsonMapper) : IntegrationTest() {
    private val password = "frase comprida de teste"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun student(): Browser =
        newBrowser(mvc, json).apply { register("Aluno", "aluno-${UUID.randomUUID()}@exemplo.test", password, mailbox) }

    private fun demoPdf(vararg pages: List<String>): ByteArray = PDDocument().use { pdf ->
        pages.forEach { lines ->
            val page = PDPage().also(pdf::addPage)
            PDPageContentStream(pdf, page).use { stream ->
                stream.beginText()
                stream.setFont(PDType1Font(Standard14Fonts.FontName.HELVETICA), 12f)
                stream.newLineAtOffset(50f, 700f)
                lines.forEach {
                    stream.showText(it)
                    stream.newLineAtOffset(0f, -18f)
                }
                stream.endText()
            }
        }
        ByteArrayOutputStream().also(pdf::save).toByteArray()
    }

    /** Fonte de demonstração com PDF guardado: página 1 com texto, página 2 só imagem (vazia). */
    private fun demoSource(owner: Browser): Pair<String, ByteArray> {
        val id = "demo-leitura-${UUID.randomUUID().toString().take(8)}"
        val form = mapOf(
            "id" to id,
            "type" to "APOSTILA",
            "title" to "DEMO — NÃO É CONTEÚDO ACADÊMICO VALIDADO",
            "rights" to "LICENCA_ABERTA",
            "license" to "CC BY 4.0",
        )
        assertThat(owner.post("/api/v1/admin/content/sources", form).status).isEqualTo(201)
        val pdf = demoPdf(listOf("DEMO texto de leitura com Músculo exemplar"), emptyList())
        assertThat(owner.upload("/api/v1/admin/content/sources/$id/file", "demo.pdf", pdf).status).isEqualTo(200)
        return id to pdf
    }

    private fun open(owner: Browser, id: String, basis: String? = "Licença CC BY 4.0 do material de demonstração") =
        owner.put("/api/v1/admin/content/sources/$id/reading", mapOf("open" to true, "basis" to basis))

    @Test
    fun `PDF fechado não abre para quem estuda, nem por link direto, até o dono liberar com motivo`() {
        val owner = owner()
        val (id, pdf) = demoSource(owner)
        val student = student()

        assertThat(student.get("/api/v1/library").body().items().map { it["sourceId"].asString() }).doesNotContain(id)
        assertThat(student.get("/api/v1/library/$id/file").status).isEqualTo(404)
        assertThat(newBrowser(mvc, json).get("/api/v1/library/$id/file").status).isEqualTo(401)
        // O dono lê para conferir, mesmo fechado.
        assertThat(owner.get("/api/v1/library/$id/file").contentAsByteArray).isEqualTo(pdf)

        assertThat(open(owner, id, basis = " ").status).isEqualTo(422)
        assertThat(open(owner, id).status).isEqualTo(204)
        val listed = student.get("/api/v1/library").body().items().first { it["sourceId"].asString() == id }
        assertThat(listed["pagesWithoutText"].asInt()).isEqualTo(1)

        val whole = student.get("/api/v1/library/$id/file")
        assertThat(whole.status).isEqualTo(200)
        assertThat(whole.contentAsByteArray).isEqualTo(pdf)
        assertThat(whole.getHeader("Cache-Control")).isEqualTo("private, no-store")
        assertThat(whole.getHeader("Accept-Ranges")).isEqualTo("bytes")

        val part = student.get("/api/v1/library/$id/file", "Range" to "bytes=10-109")
        assertThat(part.status).isEqualTo(206)
        assertThat(part.contentAsByteArray).isEqualTo(pdf.copyOfRange(10, 110))
        assertThat(part.getHeader("Content-Range")).isEqualTo("bytes 10-109/${pdf.size}")
        val tail = student.get("/api/v1/library/$id/file", "Range" to "bytes=-20")
        assertThat(tail.contentAsByteArray).isEqualTo(pdf.copyOfRange(pdf.size - 20, pdf.size))
        assertThat(student.get("/api/v1/library/$id/file", "Range" to "bytes=${pdf.size}-").status).isEqualTo(416)

        owner.put("/api/v1/admin/content/sources/$id/reading", mapOf("open" to false, "basis" to null))
        assertThat(student.get("/api/v1/library/$id/file").status).isEqualTo(404)
    }

    @Test
    fun `busca acha sem acento e avisa as páginas sem texto`() {
        val owner = owner()
        val (id, _) = demoSource(owner)
        open(owner, id)
        val student = student()
        val found = student.get("/api/v1/library/$id/search?q=musculo").body()
        assertThat(found["matches"][0]["page"].asInt()).isEqualTo(1)
        assertThat(found["matches"][0]["snippet"].asString()).contains("Músculo exemplar")
        assertThat(found["pagesWithoutText"].items().map { it.asInt() }).containsExactly(2)
        assertThat(student.get("/api/v1/library/$id/search?q=inexistente").body()["matches"].size()).isZero()
    }

    @Test
    fun `marcação é de quem fez, não duplica ao reenviar e entra na exportação`() {
        val owner = owner()
        val (id, _) = demoSource(owner)
        open(owner, id)
        val ana = student()
        val mark = UUID.randomUUID().toString()
        val highlight = mapOf(
            "page" to 1,
            "kind" to "DESTAQUE",
            "color" to "AMARELO",
            "quote" to "Músculo exemplar",
            "prefix" to "texto de leitura com ",
            "suffix" to "",
            "startOffset" to 26,
            "endOffset" to 42,
            "note" to "nota de teste",
        )
        assertThat(ana.put("/api/v1/library/$id/marks/$mark", highlight).status).isEqualTo(200)
        assertThat(ana.put("/api/v1/library/$id/marks/$mark", highlight + ("color" to "VERDE")).status).isEqualTo(200)
        val saved = ana.get("/api/v1/library/$id/marks").body().items()
        assertThat(saved).hasSize(1)
        assertThat(saved[0]["color"].asString()).isEqualTo("VERDE")
        assertThat(saved[0]["quote"].asString()).isEqualTo("Músculo exemplar")
        assertThat(ana.get("/api/v1/library/marks?q=NOTA").body().size()).isEqualTo(1)
        assertThat(
            ana.put("/api/v1/library/$id/marks/x${UUID.randomUUID()}", highlight + ("page" to 3)).status,
        ).isEqualTo(422)

        val beto = student()
        assertThat(beto.get("/api/v1/library/$id/marks").body().size()).isZero()
        assertThat(beto.put("/api/v1/library/$id/marks/$mark", highlight).status).isEqualTo(409)
        assertThat(beto.delete("/api/v1/library/$id/marks/$mark").status).isEqualTo(404)

        val exported = ana.post("/api/v1/me/export", mapOf("password" to password)).body()
        assertThat(exported["marcacoesPdf"][0]["note"].asString()).isEqualTo("nota de teste")
        assertThat(ana.delete("/api/v1/library/$id/marks/$mark").status).isEqualTo(204)
        assertThat(ana.get("/api/v1/library/$id/marks").body().size()).isZero()
    }
}
