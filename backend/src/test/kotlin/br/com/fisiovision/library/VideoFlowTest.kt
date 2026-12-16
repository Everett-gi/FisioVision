package br.com.fisiovision.library

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.Browser
import br.com.fisiovision.identity.newBrowser
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/** Vídeos de ponta a ponta. O "vídeo" é um arquivo de teste com o cabeçalho de WebM; nada vem de terceiros. */
class VideoFlowTest(private val mvc: MockMvc, private val json: JsonMapper) : IntegrationTest() {
    private val password = "frase comprida de teste"
    private val admin = "/api/v1/admin/videos"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun student(): Browser =
        newBrowser(mvc, json).apply { register("Aluno", "aluno-${UUID.randomUUID()}@exemplo.test", password, mailbox) }

    private val webm = byteArrayOf(0x1A, 0x45, 0xDF.toByte(), 0xA3.toByte()) + ByteArray(4_000) { (it % 251).toByte() }

    private val vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nLegenda de demonstração\n"

    private fun form(chapters: List<Map<String, Any>> = emptyList()) = mapOf(
        "title" to "DEMO vídeo de teste",
        "description" to "descrição de teste",
        "objective" to null,
        "taxonomyId" to "membros-superiores",
        "conceptId" to null,
        "origin" to "Gravado para o teste",
        "license" to "Uso no app, autorização de teste",
        "sourceId" to null,
        "pageStart" to null,
        "pageEnd" to null,
        "noSpeech" to false,
        "durationMs" to 2_000,
        "chapters" to chapters,
    )

    private fun publishedVideo(owner: Browser): String {
        val id = owner.post(admin, mapOf("title" to "DEMO vídeo de teste")).body()["video"]["id"].asString()
        owner.put("$admin/$id", form(listOf(mapOf("startMs" to 1_000, "title" to "Segunda parte"))))
        owner.upload("$admin/$id/file", "demo.webm", webm)
        owner.put("$admin/$id/tracks/pt-BR", mapOf("label" to "Português", "vtt" to vtt))
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        return id
    }

    @Test
    fun `vídeo só vai ao ar com arquivo de vídeo, origem, licença e legenda`() {
        val owner = owner()
        val created = owner.post(admin, mapOf("title" to "DEMO vídeo de teste")).body()
        val id = created["video"]["id"].asString()
        assertThat(created["problems"].items().map { it.asString() }).contains("Envie o arquivo do vídeo.")
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(422)

        assertThat(owner.upload("$admin/$id/file", "falso.webm", "não sou vídeo".toByteArray()).status).isEqualTo(422)
        assertThat(owner.upload("$admin/$id/file", "demo.webm", webm).status).isEqualTo(200)
        assertThat(owner.put("$admin/$id/tracks/pt-BR", mapOf("label" to "Português", "vtt" to "legenda solta")).status)
            .isEqualTo(422)
        owner.put("$admin/$id", form())
        val missing = owner.post("$admin/$id/publish")
        assertThat(missing.body()["detail"].asString()).contains("legenda em português")

        val student = student()
        assertThat(student.get("/api/v1/videos/$id").status).isEqualTo(404)
        assertThat(student.get("/api/v1/videos/$id/file").status).isEqualTo(404)
        assertThat(owner.get("/api/v1/videos/$id").status).isEqualTo(200)

        owner.put("$admin/$id/tracks/pt-BR", mapOf("label" to "Português", "vtt" to vtt))
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        assertThat(student.get("/api/v1/videos").body().items().map { it["id"].asString() }).contains(id)
    }

    @Test
    fun `quem estuda assiste em pedaços, lê a legenda, retoma de onde parou e anota`() {
        val id = publishedVideo(owner())
        val student = student()
        val video = student.get("/api/v1/videos/$id").body()
        assertThat(video["tracks"][0]["lang"].asString()).isEqualTo("pt-BR")
        assertThat(video["chapters"][0]["title"].asString()).isEqualTo("Segunda parte")
        assertThat(video.toString()).doesNotContain("storage")

        val part = student.get("/api/v1/videos/$id/file", "Range" to "bytes=0-99")
        assertThat(part.status).isEqualTo(206)
        assertThat(part.contentAsByteArray).isEqualTo(webm.copyOfRange(0, 100))
        assertThat(part.contentType).isEqualTo("video/webm")
        val track = student.get("/api/v1/videos/$id/tracks/pt-BR")
        assertThat(track.contentAsString).startsWith("WEBVTT").contains("Legenda de demonstração")
        assertThat(track.contentType).startsWith("text/vtt")

        assertThat(
            student.put("/api/v1/videos/$id/progress", mapOf("positionMs" to 1_500, "completed" to false)).status,
        )
            .isEqualTo(204)
        student.put("/api/v1/videos/$id/favorite", mapOf("favorite" to true))
        val again = student.get("/api/v1/videos/$id").body()
        assertThat(again["positionMs"].asLong()).isEqualTo(1_500)
        assertThat(again["favorite"].asBoolean()).isTrue()

        val note = UUID.randomUUID().toString()
        val body = mapOf("atMs" to 1_200, "text" to "nota de teste")
        assertThat(student.put("/api/v1/videos/$id/notes/$note", body).status).isEqualTo(200)
        assertThat(student.put("/api/v1/videos/$id/notes/$note", body).status).isEqualTo(200)
        assertThat(student.get("/api/v1/videos/$id").body()["notes"].size()).isEqualTo(1)

        val other = student()
        assertThat(other.get("/api/v1/videos/$id").body()["notes"].size()).isZero()
        assertThat(other.get("/api/v1/videos/$id").body()["positionMs"].asLong()).isZero()
        assertThat(other.put("/api/v1/videos/$id/notes/$note", body).status).isEqualTo(409)
        assertThat(other.delete("/api/v1/videos/$id/notes/$note").status).isEqualTo(404)

        val exported = student.post("/api/v1/me/export", mapOf("password" to password)).body()
        assertThat(exported["videos"]["notas"][0]["text"].asString()).isEqualTo("nota de teste")
        assertThat(exported["videos"]["progresso"][0]["position_ms"].asInt()).isEqualTo(1_500)
    }
}
