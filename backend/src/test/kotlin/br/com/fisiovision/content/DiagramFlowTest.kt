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

/** Mapas e linhas do tempo. Todo texto aqui é de teste; nenhum vem das fontes. */
class DiagramFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "frase comprida de teste"
    private val admin = "/api/v1/admin/diagrams"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private val ref = mapOf("sourceId" to "demo-superior", "pageStart" to 12, "pageEnd" to 12)

    private fun draft(body: Map<String, Any?>) = mapOf(
        "title" to "DEMO mapa de teste",
        "description" to null,
        "taxonomyId" to "membros-superiores",
        "body" to body,
    )

    @Test
    fun `mapa só vai ao ar com toda ligação explicada e relação citada, e tem versão em lista para todos`() {
        val owner = owner()
        val id = owner.post(admin, mapOf("kind" to "MAPA", "title" to "DEMO mapa de teste")).body()["id"].asString()
        val nodes = listOf(
            mapOf("id" to "a", "label" to "conceito A de teste"),
            mapOf("id" to "b", "label" to "conceito B de teste", "group" to "ESTRUTURA"),
            mapOf("id" to "c", "label" to "conceito C de teste", "note" to "nota de teste"),
        )
        val loose = listOf(
            mapOf("from" to "a", "to" to "b", "label" to "", "tree" to true),
            mapOf("from" to "a", "to" to "c", "label" to "contém", "tree" to true),
            mapOf("from" to "b", "to" to "c", "label" to "relaciona-se com", "tree" to false),
        )
        val saved = owner.put(
            "$admin/$id/draft",
            draft(mapOf("root" to "a", "nodes" to nodes, "edges" to loose)),
        ).body()
        assertThat(
            saved["open"]["problems"].items().map {
                it.asString()
            },
        ).anyMatch { it.startsWith("Toda ligação precisa dizer") }
            .anyMatch { it.contains("precisa de fonte e página") }
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(422)
        assertThat(newBrowser(mvc, json).get("/api/v1/diagrams/$id").status).isEqualTo(404)

        val fixed = listOf(
            mapOf("from" to "a", "to" to "b", "label" to "inclui", "tree" to true),
            mapOf("from" to "a", "to" to "c", "label" to "contém", "tree" to true),
            mapOf("from" to "b", "to" to "c", "label" to "relaciona-se com", "tree" to false, "refs" to listOf(ref)),
        )
        val withRefs = nodes.map { if (it["id"] == "c") it + ("refs" to listOf(ref)) else it }
        owner.put("$admin/$id/draft", draft(mapOf("root" to "a", "nodes" to withRefs, "edges" to fixed)))
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)

        // Sem login: conteúdo publicado é aberto, como a ficha.
        val visitor = newBrowser(mvc, json)
        val public = visitor.get("/api/v1/diagrams/$id").body()
        assertThat(public["regionId"].asString()).isEqualTo("membros-superiores")
        assertThat(
            public["body"]["edges"].items().map {
                it["label"].asString()
            },
        ).containsExactly("inclui", "contém", "relaciona-se com")
        assertThat(visitor.get("/api/v1/diagrams").body().items().map { it["id"].asString() }).contains(id)

        // Versão nova não tira a publicada do ar, e a publicada não muda.
        owner.post("$admin/$id/revision")
        owner.put(
            "$admin/$id/draft",
            draft(
                mapOf(
                    "root" to "a",
                    "nodes" to withRefs.take(1),
                    "edges" to emptyList<Any>(),
                ),
            ),
        )
        assertThat(visitor.get("/api/v1/diagrams/$id").body()["body"]["nodes"].size()).isEqualTo(3)
        val changeLive = runCatching {
            db.execute("update diagram_version set title = 'x' where diagram_id = ? and state = 'PUBLICADO'", id)
        }
        assertThat(changeLive.isFailure).isTrue()
    }

    @Test
    fun `linha do tempo pede fonte em cada evento e sai em ordem cronológica`() {
        val owner = owner()
        val id = owner.post(
            admin,
            mapOf("kind" to "LINHA_DO_TEMPO", "title" to "DEMO linha de teste"),
        ).body()["id"].asString()
        val events = listOf(
            mapOf("start" to 1990, "title" to "evento de teste posterior", "refs" to listOf(ref)),
            mapOf("start" to 1950, "end" to 1940, "title" to "evento de teste anterior"),
        )
        val saved = owner.put("$admin/$id/draft", draft(mapOf("events" to events))).body()
        assertThat(saved["open"]["problems"].items().map { it.asString() })
            .contains("O evento \"evento de teste anterior\" termina antes de começar.")
            .contains("O evento \"evento de teste anterior\" precisa de fonte e página.")
        val ok = listOf(
            events[0],
            mapOf(
                "start" to 1950,
                "end" to 1960,
                "label" to "anos 1950",
                "title" to "evento de teste anterior",
                "refs" to listOf(ref),
            ),
        )
        owner.put("$admin/$id/draft", draft(mapOf("events" to ok)))
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        val public = newBrowser(mvc, json).get("/api/v1/diagrams/$id").body()
        assertThat(public["body"]["events"].items().map { it["start"].asInt() }).containsExactly(1950, 1990)
    }

    @Test
    fun `linha do tempo em semanas só vai ao ar dizendo a partir de quando conta`() {
        val owner = owner()
        val id = owner.post(
            admin,
            mapOf("kind" to "LINHA_DO_TEMPO", "title" to "DEMO fases de teste"),
        ).body()["id"].asString()
        val event = mapOf("start" to 0, "end" to 2, "title" to "fase de teste", "refs" to listOf(ref))
        fun save(vararg body: Pair<String, Any?>) =
            owner.put("$admin/$id/draft", draft(mapOf("events" to listOf(event), *body))).body()["open"]

        val withoutSince = save("unit" to "SEMANA", "since" to "  ")
        assertThat(withoutSince["problems"].items().map { it.asString() })
            .containsExactly("Diga a partir de quando a linha conta.")
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(422)

        assertThat(save("unit" to "SEMANA", "since" to " dia da cirurgia ")["problems"].size()).isZero()
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        val public = newBrowser(mvc, json).get("/api/v1/diagrams/$id").body()["body"]
        assertThat(public["unit"].asString()).isEqualTo("SEMANA")
        assertThat(public["since"].asString()).isEqualTo("dia da cirurgia")
    }

    @Test
    fun `linha do tempo sem unidade conta em anos do calendário, que não pedem ponto de partida`() {
        val owner = owner()
        val id = owner.post(
            admin,
            mapOf("kind" to "LINHA_DO_TEMPO", "title" to "DEMO história de teste"),
        ).body()["id"].asString()
        val event = mapOf("start" to 1950, "title" to "evento de teste", "refs" to listOf(ref))
        val open = owner.put(
            "$admin/$id/draft",
            draft(mapOf("events" to listOf(event), "since" to "sobra de outra unidade")),
        ).body()["open"]
        assertThat(open["body"]["unit"].asString()).isEqualTo("ANO")
        assertThat(open["body"]["since"].isNull).isTrue()
        assertThat(open["problems"].size()).isZero()
    }

    @Test
    fun `linha gravada antes de existir unidade continua em anos`() {
        val owner = owner()
        val id = owner.post(
            admin,
            mapOf("kind" to "LINHA_DO_TEMPO", "title" to "DEMO linha antiga"),
        ).body()["id"].asString()
        val old = """{"root":null,"nodes":[],"edges":[],"events":[{"id":"t1","start":1950,"title":"evento antigo"}]}"""
        db.execute("update diagram_version set payload = ? where diagram_id = ?", old, id)
        val body = owner.get("$admin/$id").body()["open"]["body"]
        assertThat(body["unit"].asString()).isEqualTo("ANO")
        assertThat(body["events"].items().single()["start"].asInt()).isEqualTo(1950)
    }

    @Test
    fun `mapa de inervação nasce das fichas publicadas, agrupa o mesmo nervo e cita a página da ficha`() {
        val owner = owner()
        listOf(
            "muscles--diafragma" to "nervo de teste ômega",
            "muscles--intercostais-externos" to "ramo de teste sigma",
            "muscles--intercostais-internos" to "Ramo de teste SIGMA",
        ).forEach { (concept, text) -> publishFicha(owner, concept, text) }

        val report = owner.post("$admin/generate").body()
        assertThat(report["created"].asInt() + report["updated"].asInt()).isPositive()
        val id = db.fetchValue("select id from diagram where generated_key = 'inervacao:tronco'") as String
        val map = owner.get("$admin/$id").body()["open"]
        assertThat(map["problems"].size()).isZero()
        val body = map["body"]
        val nerve = body["nodes"].items().first { it["label"].asString() == "ramo de teste sigma" }
        val muscles = body["edges"].items().filter { it["from"].asString() == nerve["id"].asString() }
        assertThat(muscles).hasSize(2)
        assertThat(muscles.map { it["label"].asString() }.toSet()).containsExactly("inerva")
        assertThat(muscles.first()["refs"][0]["pageStart"].asInt()).isEqualTo(21)

        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        assertThat(owner.post("$admin/generate").body()["unchanged"].asInt()).isPositive()
    }

    private fun publishFicha(owner: Browser, concept: String, inervacao: String) {
        val content = "/api/v1/admin/content"
        val existing = db.fetchValue("select id from content_item where concept_id = ?", concept) as String?
        val id = if (existing == null) {
            owner.post("$content/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        } else {
            owner.post("$content/items/$existing/revision")
            existing
        }
        val refs = listOf(
            mapOf(
                "field" to "inervacao",
                "sourceId" to "demo-inferior",
                "pageStart" to 21,
                "pageEnd" to 21,
            ),
        )
        owner.put("$content/items/$id/draft", mapOf("fields" to mapOf("inervacao" to inervacao), "references" to refs))
        assertThat(owner.post("$content/items/$id/publish", mapOf("contentChange" to false)).status).isEqualTo(204)
    }
}
