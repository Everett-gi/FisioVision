package br.com.fisiovision.content

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.content.clinical.ClinicalBody
import br.com.fisiovision.content.clinical.ClinicalDraft
import br.com.fisiovision.content.clinical.ClinicalService
import br.com.fisiovision.content.sources.OpenLicense
import br.com.fisiovision.identity.newBrowser
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.nio.file.Files
import java.util.UUID

class ClosedSourcesTest(
    private val mvc: MockMvc,
    private val json: JsonMapper,
    private val db: DSLContext,
    private val clinical: ClinicalService,
) : IntegrationTest() {
    private val password = "frase comprida de teste"
    private val api = "/api/v1/admin/content/sources/closed"

    @Test
    fun `só passa licença que deixa adaptar e vender`() {
        listOf("CC0 1.0", "CC BY 4.0", "CC BY-SA 4.0", "cc-by-sa 3.0", "Domínio público").forEach {
            assertThat(OpenLicense.accepts(SourceRights.LICENCA_ABERTA, it)).`as`(it).isTrue()
        }
        listOf("CC BY-NC 4.0", "CC BY-NC-SA 4.0", "CC BY-ND 4.0", "CC BY NC", "uso educacional", "", null).forEach {
            assertThat(OpenLicense.accepts(SourceRights.LICENCA_ABERTA, it)).`as`(it).isFalse()
        }
        assertThat(OpenLicense.accepts(SourceRights.RESERVADO, "CC BY 4.0")).isFalse()
    }

    @Test
    fun `toda fonte que vem com o app tem licença que serve`() {
        val shipped: List<Map<String, Any?>> =
            json.readValue(Files.readString(repoRoot.resolve("content/fontes.json")))
        assertThat(shipped).isNotEmpty().allSatisfy {
            val rights = SourceRights.valueOf(it["rights"] as String)
            assertThat(OpenLicense.accepts(rights, it["license"] as String?)).`as`("${it["id"]}").isTrue()
        }
    }

    private fun closedSource(): String = "fechada-${UUID.randomUUID().toString().take(8)}".also {
        db.execute("insert into source (id, type, title, rights) values (?, 'LIVRO', ?, 'RESERVADO')", it, "DEMO $it")
    }

    private fun case(source: String) = CaseBody(
        origin = CaseOrigin.FICTICIO,
        steps = listOf(
            CaseStep(
                stage = CaseStage.EXAME,
                facts = listOf(CaseFact("achado de teste", refs = listOf(QuestionRef(source, 1, 1)))),
            ),
        ),
    )

    private fun ship(id: String, source: String): ClinicalDraft {
        val draft = ClinicalDraft("DEMO $id", null, null, "tronco", ClinicalBody(case = case(source)))
        clinical.importDraft(id, ClinicalKind.CASO, draft)
        return draft
    }

    private fun exists(table: String, id: String) = db.fetchValue("select count(*) from $table where id = ?", id) == 1

    @Test
    fun `apaga a fonte fechada, o PDF e o rascunho que veio com ela, e guarda o que o dono escreveu`() {
        val owner = newBrowser(mvc, json).apply {
            if (login("primeira-admin@exemplo.test", password).status != 204) {
                register("Admin", "primeira-admin@exemplo.test", password, mailbox)
            }
        }
        val loose = closedSource()
        val used = closedSource()
        ship("caso-$loose", loose)
        val draft = ship("caso-$used", used)
        clock.advance(java.time.Duration.ofMinutes(1))
        clinical.edit("caso-$used", draft.copy(title = "DEMO do dono"), "dono")
        val storage = UUID.randomUUID().toString()
        val file = Files.createDirectories(workDir.resolve("media/fontes")).resolve("$storage.fve")
        Files.writeString(file, "cifrado")
        db.execute(
            "insert into source_file (sha256, source_id, file_name, page_count, pages_without_text, storage_id) " +
                "values (?, ?, 'x.pdf', 1, 0, ?)",
            UUID.randomUUID().toString().replace("-", "").repeat(2),
            loose,
            storage,
        )

        val listed = items(json.readTree(owner.get(api).contentAsString)).associateBy { it["id"].asString() }
        assertThat(listed).doesNotContainKeys("demo-superior", "z-anatomy-ta2")
        assertThat(listed.getValue(loose)["fileStored"].asBoolean()).isTrue()
        assertThat(texts(listed.getValue(loose)["shippedDrafts"])).containsExactly("DEMO caso-$loose")
        assertThat(texts(listed.getValue(used)["uses"])).containsExactly("Caso ou protocolo: DEMO do dono")

        val left = items(json.readTree(owner.delete(api).contentAsString)).map { it["id"].asString() }
        assertThat(left).contains(used).doesNotContain(loose)
        assertThat(exists("source", loose)).isFalse()
        assertThat(exists("clinical_item", "caso-$loose")).isFalse()
        assertThat(file).doesNotExist()
        assertThat(exists("source", used)).isTrue()
        assertThat(clinical.view("caso-$used")!!.open!!.title).isEqualTo("DEMO do dono")
        assertThat(Files.list(workDir.resolve("backups")).use { it.count() }).isPositive()
        assertThat(
            db.fetchValue("select count(*) from audit_event where action = 'FONTE_EXCLUIDA' and target_id = ?", loose),
        )
            .isEqualTo(1)
    }

    @Test
    fun `quem estuda não vê nem apaga`() {
        val student = newBrowser(mvc, json).apply {
            register("Aluno", "a-${UUID.randomUUID()}@exemplo.test", password, mailbox)
        }
        assertThat(student.get(api).status).isEqualTo(403)
        assertThat(student.delete(api).status).isEqualTo(403)
    }

    private fun items(node: JsonNode) = node.iterator().asSequence().toList()

    private fun texts(node: JsonNode) = items(node).map { it.asString() }
}
