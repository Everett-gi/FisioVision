package br.com.fisiovision.study

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.newBrowser
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.condition.EnabledIfSystemProperty
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path

/**
 * Conferência local com os PDFs de verdade, que não vão para o repositório. Só roda quando alguém aponta
 * a pasta: `./gradlew test --tests '*RealSourcesCheck' -Dfontes=../Fontes`. No CI fica desligado.
 *
 * Banco temporário do teste: envia as aulas, extrai os rascunhos de ficha, publica todos como se o dono
 * tivesse conferido, gera os cartões e conta. Não imprime texto das fontes, só números.
 */
@EnabledIfSystemProperty(named = "fontes", matches = ".+")
class RealSourcesCheck(private val mvc: MockMvc, private val json: JsonMapper) : IntegrationTest() {
    private val folder = Path.of(System.getProperty("fontes"))
    private val password = "frase comprida de teste"

    private fun items(node: JsonNode): List<JsonNode> = node.iterator().asSequence().toList()

    @Test
    fun `as aulas reais viram rascunhos de ficha e depois cartões`() {
        val admin = newBrowser(mvc, json).apply {
            if (login("primeira-admin@exemplo.test", password).status != 204) {
                register("Admin", "primeira-admin@exemplo.test", password, mailbox)
            }
        }
        val catalog = items(json.readTree(Files.readString(repoRoot.resolve("content/fontes.json"))))
        val lessons = catalog.filter { it["id"].asString().startsWith("aula-") }
        val report = mutableListOf<String>()
        for (source in lessons) {
            val id = source["id"].asString()
            val file = folder.resolve(source["file"]["name"].asString())
            assertThat(file).`as`("arquivo de $id").exists()
            val upload = admin.upload(
                "/api/v1/admin/content/sources/$id/file",
                file.fileName.toString(),
                Files.readAllBytes(file),
            )
            assertThat(upload.status).`as`("envio de $id: ${upload.contentAsString}").isEqualTo(200)
            val extraction = json.readTree(
                admin.post("/api/v1/admin/content/sources/$id/extract-fichas").contentAsString,
            )
            report +=
                "$id: ${extraction["created"].asInt()} rascunhos, ${extraction["needsManualWork"].size()} pedem ajuste à mão"
        }

        val drafts = items(json.readTree(admin.get("/api/v1/admin/content/items?state=RASCUNHO").contentAsString))
        var published = 0
        for (draft in drafts) {
            if (admin.post("/api/v1/admin/content/items/${draft["id"].asString()}/publish").status == 204) published++
        }
        assertThat(admin.get("/api/v1/admin/content/cards").status).isEqualTo(200)
        val cards = items(json.readTree(admin.get("/api/v1/admin/content/cards").contentAsString))
        val byField = cards.groupingBy { it["field"].asString() }.eachCount()
        val muscles = cards.map { it["conceptId"].asString() }.toSet()
        report += "fichas publicadas no teste: $published de ${drafts.size}"
        report += "cartões em rascunho: ${cards.size} de ${muscles.size} músculos, por campo: $byField"
        report +=
            "todos em rascunho: ${cards.all {
                it["state"].asString() == "RASCUNHO"
            }}; todos com fonte: ${cards.all { it["ready"].asBoolean() }}"
        println(report.joinToString("\n", prefix = "\n== Fontes reais ==\n"))

        assertThat(muscles.size).isGreaterThanOrEqualTo(50)
        assertThat(cards).allMatch { it["state"].asString() == "RASCUNHO" && it["ready"].asBoolean() }
    }
}
