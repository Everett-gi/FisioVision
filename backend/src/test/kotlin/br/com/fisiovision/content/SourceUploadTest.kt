package br.com.fisiovision.content

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.newBrowser
import br.com.fisiovision.platform.files.FileVault
import org.apache.pdfbox.pdmodel.PDDocument
import org.apache.pdfbox.pdmodel.PDPage
import org.apache.pdfbox.pdmodel.PDPageContentStream
import org.apache.pdfbox.pdmodel.font.PDType1Font
import org.apache.pdfbox.pdmodel.font.Standard14Fonts
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.json.JsonMapper
import java.io.ByteArrayOutputStream
import java.nio.file.Files
import java.util.UUID

class SourceUploadTest(
    private val mvc: MockMvc,
    private val json: JsonMapper,
    private val db: DSLContext,
    private val vault: FileVault,
) : IntegrationTest() {
    private val password = "frase comprida de teste"

    /** PDF de demonstração gerado no teste. Nenhum material de terceiro entra no repositório. */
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

    private fun admin() = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status !=
            204
        ) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    @Test
    fun `PDF enviado fica cifrado, gera texto por página e não entra duas vezes`() {
        val admin = admin()
        val source = "demo-${UUID.randomUUID().toString().take(8)}"
        val form = mapOf(
            "id" to source,
            "type" to "APOSTILA",
            "title" to "DEMO — NÃO É CONTEÚDO ACADÊMICO VALIDADO",
            "rights" to "NAO_INFORMADO",
        )
        assertThat(admin.post("/api/v1/admin/content/sources", form).status).isEqualTo(201)

        val pdf = demoPdf(listOf("DEMO marcador-secreto-123"), emptyList())
        val upload = admin.upload("/api/v1/admin/content/sources/$source/file", "qualquer.pdf", pdf)
        assertThat(upload.status).`as`(upload.contentAsString).isEqualTo(200)
        assertThat(json.readTree(upload.contentAsString)["pagesWithoutText"].asInt()).isEqualTo(1)

        val storage = db.fetchValue("select storage_id from source_file where source_id = ?", source) as String
        val onDisk = Files.readAllBytes(workDir.resolve("media/fontes/$storage.fve"))
        assertThat(String(onDisk, Charsets.ISO_8859_1)).doesNotContain("marcador-secreto").doesNotContain("%PDF")
        assertThat(vault.read(storage).use { it.readAllBytes() }).isEqualTo(pdf)
        assertThat(
            json.readTree(
                admin.get("/api/v1/admin/content/sources/$source/pages/1").contentAsString,
            )["text"].asString(),
        )
            .contains("marcador-secreto-123")

        assertThat(admin.upload("/api/v1/admin/content/sources/$source/file", "de-novo.pdf", pdf).status).isEqualTo(409)
    }

    @Test
    fun `observação editorial é recado do dono, quem estuda não recebe`() {
        val admin = admin()
        val source = "demo-${UUID.randomUUID().toString().take(8)}"
        val form = mapOf(
            "id" to source,
            "type" to "ARTIGO",
            "title" to "DEMO — fonte com recado",
            "rights" to "NAO_INFORMADO",
            "doi" to "10.1000/demo",
            "note" to "DEMO recado interno",
        )
        assertThat(admin.post("/api/v1/admin/content/sources", form).status).isEqualTo(201)

        val visitor = newBrowser(mvc, json)
        listOf("/api/v1/sources", "/api/v1/sources/$source").forEach {
            assertThat(visitor.get(it).contentAsString).contains(source).doesNotContain("recado interno")
        }
        assertThat(visitor.get("/api/v1/admin/content/sources").status).isEqualTo(401)

        val mine = json.readTree(admin.get("/api/v1/admin/content/sources").contentAsString)
            .single { it["source"]["id"].asString() == source }
        assertThat(mine["note"].asString()).isEqualTo("DEMO recado interno")
        assertThat(mine["source"]["doi"].asString()).isEqualTo("10.1000/demo")
    }

    @Test
    fun `PDF só citado na carga inicial é guardado quando o dono envia o mesmo arquivo`() {
        val admin = admin()
        val source = "demo-${UUID.randomUUID().toString().take(8)}"
        admin.post(
            "/api/v1/admin/content/sources",
            mapOf("id" to source, "type" to "AULA", "title" to "DEMO — aula citada", "rights" to "NAO_INFORMADO"),
        )
        val pdf = demoPdf(listOf("DEMO pagina um"), listOf("DEMO pagina dois"))
        val sha = java.util.HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(pdf))
        // Como `content/fontes.json` faz com os PDFs reais: hash e páginas, sem o arquivo.
        db.execute(
            "insert into source_file (sha256, source_id, file_name, page_count, pages_without_text) values (?, ?, ?, 2, 0)",
            sha,
            source,
            "Aula original.pdf",
        )

        val upload = admin.upload("/api/v1/admin/content/sources/$source/file", "aula.pdf", pdf)
        assertThat(upload.status).`as`(upload.contentAsString).isEqualTo(200)
        assertThat(db.fetchValue("select storage_id from source_file where sha256 = ?", sha)).isNotNull()
        assertThat(
            db.fetchValue("select file_name from source_file where sha256 = ?", sha),
        ).isEqualTo("Aula original.pdf")
        assertThat(
            json.readTree(
                admin.get("/api/v1/admin/content/sources/$source/pages/2").contentAsString,
            )["text"].asString(),
        ).contains("DEMO pagina dois")

        val again = admin.upload("/api/v1/admin/content/sources/$source/file", "de-novo.pdf", pdf)
        assertThat(json.readTree(again.contentAsString)["code"].asString()).isEqualTo("ARQUIVO_JA_CADASTRADO")
        val other = admin.upload("/api/v1/admin/content/sources/demo-superior/file", "aula.pdf", pdf)
        assertThat(json.readTree(other.contentAsString)["code"].asString()).isEqualTo("ARQUIVO_JA_CADASTRADO")
    }

    @Test
    fun `arquivo que não é PDF é recusado mesmo com nome e tipo de PDF`() {
        val admin = admin()
        val before = storedFiles()
        val response = admin.upload(
            "/api/v1/admin/content/sources/demo-superior/file",
            "livro.pdf",
            "<script>alert(1)</script>".toByteArray(),
        )
        assertThat(json.readTree(response.contentAsString)["code"].asString()).isEqualTo("NAO_E_PDF")
        assertThat(storedFiles()).isEqualTo(before)
    }

    private fun storedFiles(): Set<String> =
        workDir.resolve("media").toFile().walk().filter { it.isFile }.map { it.path }.toSet()
}
