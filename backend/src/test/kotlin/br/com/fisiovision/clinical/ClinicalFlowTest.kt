package br.com.fisiovision.clinical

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

/** Casos e protocolos de ponta a ponta. Todo texto aqui é de teste; nenhum vem das fontes. */
class ClinicalFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "frase comprida de teste"
    private val admin = "/api/v1/admin/clinical"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(getContentAsString(Charsets.UTF_8))

    private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

    private fun MockHttpServletResponse.code() = body()["code"].asString()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun student(): Browser = newBrowser(mvc, json).apply {
        register("Aluno", "a-${UUID.randomUUID()}@exemplo.test", password, mailbox)
    }

    private fun page(number: Int) = mapOf("sourceId" to "demo-superior", "pageStart" to number, "pageEnd" to number)

    private fun cited(text: String, page: Int) = mapOf("text" to text, "refs" to listOf(page(page)))

    private fun option(text: String, rating: String) = mapOf(
        "text" to text,
        "rating" to rating,
        "feedback" to "explicação de $text",
        "consequence" to "na simulação, $text",
        "refs" to listOf(page(5)),
    )

    private val caseBody = mapOf(
        "origin" to "FICTICIO",
        "steps" to listOf(
            mapOf(
                "stage" to "ANAMNESE",
                "facts" to listOf(mapOf("text" to "pessoa inventada para teste", "invented" to true)),
                "conceptIds" to listOf("muscles--diafragma"),
                "decision" to mapOf(
                    "question" to "o que perguntar no teste?",
                    "multiple" to false,
                    "options" to listOf(option("pergunta A", "ADEQUADA"), option("pergunta B", "INADEQUADA")),
                ),
            ),
            mapOf("stage" to "EXAME", "facts" to listOf(cited("achado de teste citado", 6))),
            mapOf(
                "stage" to "CONDUTA",
                "decision" to mapOf(
                    "question" to "o que fazer no teste?",
                    "multiple" to true,
                    "options" to listOf(
                        option("conduta A", "ADEQUADA"),
                        option("conduta B", "PARCIAL"),
                        option("conduta C", "INADEQUADA"),
                    ),
                ),
            ),
        ),
        "closing" to listOf(cited("fechamento de teste", 7)),
    )

    private val protocolBody = mapOf(
        "guidelineId" to "demo-superior",
        "condition" to cited("condição de teste", 3),
        "evidence" to mapOf(
            "level" to "LACUNA",
            "grade" to "sem consenso",
            "note" to "a fonte de teste diz que falta estudo",
            "refs" to listOf(page(3)),
        ),
        "contraindications" to listOf(cited("contraindicação de teste", 4)),
        "phases" to listOf(
            mapOf(
                "name" to "primeira",
                "exercises" to listOf(
                    mapOf(
                        "name" to "exercício de teste",
                        "parameters" to listOf(
                            mapOf("kind" to "SERIES", "text" to "3 séries de teste", "refs" to listOf(page(4))),
                        ),
                        "evidence" to mapOf("level" to "MODERADA", "refs" to listOf(page(4))),
                        "conceptIds" to listOf("muscles--diafragma"),
                    ),
                ),
                "advance" to listOf(cited("critério de teste", 5)),
            ),
        ),
    )

    private fun draft(part: String, body: Map<String, Any?>, links: Map<String, Any?> = emptyMap()) = mapOf(
        "title" to "DEMO clínico de teste",
        "summary" to "resumo de teste",
        "taxonomyId" to "tronco",
        "body" to mapOf(part to body, "links" to links),
    )

    private fun checked(view: JsonNode) = view["open"]["citations"].items().map {
        mapOf(
            "sourceId" to it["ref"]["sourceId"].asString(),
            "pageStart" to it["ref"]["pageStart"].asInt(),
            "pageEnd" to it["ref"]["pageEnd"].asInt(),
        )
    }

    private fun create(owner: Browser, kind: String): String =
        owner.post(admin, mapOf("kind" to kind, "title" to "DEMO clínico de teste")).body()["id"].asString()

    /** Cria, preenche, revisa e publica. */
    private fun publish(owner: Browser, kind: String, draft: Map<String, Any?>): String {
        val id = create(owner, kind)
        val saved = owner.put("$admin/$id/draft", draft).body()
        assertThat(saved["open"]["problems"].items()).isEmpty()
        val review = mapOf("checked" to checked(saved), "noRealPerson" to true)
        assertThat(owner.post("$admin/$id/review", review).status).isEqualTo(200)
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        return id
    }

    @Test
    fun `sem revisão registrada não vai ao ar, nem pela API nem direto no banco`() {
        val owner = owner()
        val id = create(owner, "CASO")
        assertThat(owner.post("$admin/$id/publish").code()).isEqualTo("CLINICO_INCOMPLETO")

        val saved = owner.put("$admin/$id/draft", draft("case", caseBody)).body()
        assertThat(saved["notice"].asString()).startsWith("Material de estudo.")
        assertThat(owner.post("$admin/$id/publish").code()).isEqualTo("SEM_REVISAO")
        val direct = runCatching {
            db.execute("update clinical_version set state = 'PUBLICADO' where item_id = ?", id)
        }
        assertThat(direct.exceptionOrNull()).hasStackTraceContaining("Sem revisao registrada nao publica")

        // Toda página citada precisa ter sido conferida, e o caso não pode identificar ninguém.
        val pages = checked(saved)
        assertThat(pages.map { it["pageStart"] }).containsExactly(5, 6, 7)
        val partial = mapOf("checked" to pages.drop(1), "noRealPerson" to true)
        assertThat(owner.post("$admin/$id/review", partial).code()).isEqualTo("CONFERENCIA_INCOMPLETA")
        assertThat(owner.post("$admin/$id/review", mapOf("checked" to pages)).code()).isEqualTo("PACIENTE_REAL")

        val full = mapOf("checked" to pages, "noRealPerson" to true, "note" to "nota de teste")
        val review = owner.post("$admin/$id/review", full).body()["open"]["review"]
        assertThat(review["reviewer"].asString()).isEqualTo("Admin")
        assertThat(review["method"].asString()).isEqualTo("PESSOA")
        assertThat(review["reviewedAt"].asString()).isNotBlank()
        assertThat(review["sources"].items().map { it["pageStart"].asInt() }).containsExactly(5, 6, 7)
        assertThat(review["sources"][0]["title"].asString()).isNotBlank()

        // Salvar igual mantém a revisão; mudar o conteúdo a derruba.
        assertThat(owner.put("$admin/$id/draft", draft("case", caseBody)).body()["open"]["review"].isNull).isFalse()
        val changed = owner.put("$admin/$id/draft", draft("case", caseBody + ("closing" to emptyList<Any>()))).body()
        assertThat(changed["open"]["review"].isNull).isTrue()
        assertThat(owner.post("$admin/$id/publish").code()).isEqualTo("SEM_REVISAO")

        owner.post("$admin/$id/review", mapOf("checked" to checked(changed), "noRealPerson" to true))
        assertThat(owner.post("$admin/$id/publish").status).isEqualTo(200)
        val erase = runCatching { db.execute("delete from clinical_review where item_id = ?", id) }
        assertThat(erase.isFailure).isTrue()
        val change = runCatching { db.execute("update clinical_version set payload = '{}' where item_id = ?", id) }
        assertThat(change.isFailure).isTrue()
    }

    @Test
    fun `o caso se revela por etapas, só mostra o feedback depois da decisão e guarda o caminho`() {
        val owner = owner()
        val id = publish(owner, "CASO", draft("case", caseBody))
        val student = student()

        val intro = student.get("/api/v1/cases/$id").body()
        assertThat(intro["notice"].asString()).contains("simulação")
        assertThat(intro["steps"].asInt()).isEqualTo(3)
        assertThat(intro["review"]["sources"].size()).isEqualTo(3)

        val runId = UUID.randomUUID().toString()
        val started = student.post("/api/v1/cases/$id/runs", mapOf("id" to runId))
        val run = started.body()
        assertThat(run["notice"].asString()).contains("simulação")
        assertThat(run["steps"].size()).isEqualTo(1)
        assertThat(run["steps"][0]["decision"]["feedback"].size()).isZero()
        assertThat(run["extras"]["structures"][0]["conceptId"].asString()).isEqualTo("muscles--diafragma")
        assertThat(started.contentAsString).doesNotContain("ADEQUADA", "conduta A", "achado de teste", "fechamento")

        val steps = "/api/v1/cases/runs/$runId/steps"
        assertThat(student.put("$steps/etapa-2", mapOf("choices" to emptyList<String>())).code())
            .isEqualTo("ETAPA_FORA_DE_ORDEM")
        assertThat(student.put("$steps/etapa-1", mapOf("choices" to emptyList<String>())).code())
            .isEqualTo("ESCOLHA_VAZIA")
        assertThat(student.put("$steps/etapa-1", mapOf("choices" to listOf("o1", "o2"))).code())
            .isEqualTo("ESCOLHA_INVALIDA")

        val first = student.put("$steps/etapa-1", mapOf("choices" to listOf("o2"))).body()
        val feedback = first["steps"][0]["decision"]["feedback"].items().first { it["key"].asString() == "o2" }
        assertThat(feedback["rating"].asString()).isEqualTo("INADEQUADA")
        assertThat(feedback["refs"][0]["pageStart"].asInt()).isEqualTo(5)
        assertThat(first["steps"].size()).isEqualTo(2)
        // Mandar de novo não muda; trocar a decisão não pode.
        assertThat(student.put("$steps/etapa-1", mapOf("choices" to listOf("o2"))).status).isEqualTo(200)
        assertThat(student.put("$steps/etapa-1", mapOf("choices" to listOf("o1"))).code()).isEqualTo("JA_RESPONDIDA")

        // Sai e volta: o percurso continua de onde parou, na mesma ordem de opções.
        assertThat(
            student.get("/api/v1/cases").body().items().first {
                it["id"].asString() == id
            }["openRunId"].asString(),
        )
            .isEqualTo(runId)
        val order = { view: JsonNode -> view["steps"][0]["decision"]["options"].items().map { it["key"].asString() } }
        assertThat(order(student.get("/api/v1/cases/runs/$runId").body())).isEqualTo(order(run))

        student.put("$steps/etapa-2", mapOf("choices" to emptyList<String>()))
        val end = student.put("$steps/etapa-3", mapOf("choices" to listOf("o2", "o1"))).body()
        assertThat(end["finishedAt"].isNull).isFalse()
        assertThat(end["closing"][0]["text"].asString()).isEqualTo("fechamento de teste")
        assertThat(end["tally"]["adequate"].asInt()).isEqualTo(1)
        assertThat(end["tally"]["partial"].asInt()).isEqualTo(1)
        assertThat(end["tally"]["inadequate"].asInt()).isEqualTo(1)

        // Outra pessoa não lê nem responde, e o percurso entra na exportação da LGPD.
        val other = student()
        assertThat(other.get("/api/v1/cases/runs/$runId").status).isEqualTo(404)
        assertThat(other.post("/api/v1/cases/$id/runs", mapOf("id" to runId)).status).isEqualTo(409)
        assertThat(student.post("/api/v1/me/export", mapOf("password" to password)).contentAsString)
            .contains(runId)
    }

    @Test
    fun `caso e fase de protocolo feitos sem internet chegam depois, com as mesmas regras`() {
        val owner = owner()
        val case = publish(owner, "CASO", draft("case", caseBody))
        val protocol = publish(owner, "PROTOCOLO", draft("protocol", protocolBody))
        val student = student()
        val pack = student.get("/api/v1/offline/content").body()["clinical"].items()
        val steps = pack.first { it["item"]["id"].asString() == case }["item"]["case"]["steps"].items()
        val phase = pack.first { it["item"]["id"].asString() == protocol }["item"]["protocol"]["phases"][0]["id"]
            .asString()
        val at = clock.instant().minusSeconds(7_200).toString()
        fun step(index: Int, vararg texts: String) = mapOf(
            "stepId" to steps[index]["id"].asString(),
            "choices" to texts.map { text ->
                steps[index]["decision"]["options"].items().first { it["text"].asString() == text }["key"].asString()
            },
            "answeredAt" to at,
        )
        fun run(vararg answers: Map<String, Any>, id: String = UUID.randomUUID().toString()) =
            mapOf("id" to id, "caseId" to case, "number" to 1, "startedAt" to at, "answers" to answers.toList())
        fun sync(vararg parts: Pair<String, Any>) =
            student.post("/api/v1/offline/sync", mapOf("sentAt" to clock.instant().toString()) + parts).body()

        val whole = run(step(0, "pergunta A"), step(1), step(2, "conduta A", "conduta C"))
        val skipped = run(step(2, "conduta A"))
        val mark = mapOf("protocolId" to protocol, "phaseId" to phase, "studied" to true, "at" to at)
        val sent = sync("runs" to listOf(whole, skipped), "phases" to listOf(mark))
        assertThat(sent["runs"].items().map { it["status"].asString() }).containsExactly("GRAVADO", "RECUSADO")
        assertThat(sent["phases"][0]["status"].asString()).isEqualTo("GRAVADO")

        val view = student.get("/api/v1/cases/runs/${whole["id"]}").body()
        assertThat(view["finishedAt"].asString().take(19)).isEqualTo(at.take(19))
        assertThat(view["tally"]["adequate"].asInt()).isEqualTo(2)
        assertThat(view["tally"]["inadequate"].asInt()).isEqualTo(1)
        // O percurso que pulou etapa não deixou nem o começo gravado.
        assertThat(student.get("/api/v1/cases/runs/${skipped["id"]}").status).isEqualTo(404)
        val copy = student.get("/api/v1/offline/progress").body()["clinical"]
        assertThat(copy["runs"].items()).hasSize(1)
        assertThat(copy["phases"][0]["phaseId"].asString()).isEqualTo(phase)
        // Desmarcada com hora mais velha: não vale mais nada.
        val old = mark + mapOf("studied" to false, "at" to clock.instant().minusSeconds(9_000).toString())
        assertThat(sync("phases" to listOf(old))["phases"][0]["status"].asString()).isEqualTo("SUPERADO")
    }

    @Test
    fun `versão nova não muda percurso começado, e caso fora do ar continua legível para quem fez`() {
        val owner = owner()
        val id = publish(owner, "CASO", draft("case", caseBody))
        val student = student()
        val runId = UUID.randomUUID().toString()
        student.post("/api/v1/cases/$id/runs", mapOf("id" to runId))

        owner.post("$admin/$id/revision")
        val oneStep = caseBody + ("steps" to (caseBody["steps"] as List<*>).take(1))
        val saved = owner.put("$admin/$id/draft", draft("case", oneStep)).body()
        assertThat(student.get("/api/v1/cases/$id").body()["steps"].asInt()).isEqualTo(3)
        assertThat(owner.post("$admin/$id/publish").code()).isEqualTo("SEM_REVISAO")
        owner.post("$admin/$id/review", mapOf("checked" to checked(saved), "noRealPerson" to true))
        val published = owner.post("$admin/$id/publish").body()
        assertThat(published["reviews"].items().map { it["number"].asInt() }).containsExactly(2, 1)

        assertThat(student.get("/api/v1/cases/$id").body()["steps"].asInt()).isEqualTo(1)
        assertThat(student.get("/api/v1/cases/runs/$runId").body()["totalSteps"].asInt()).isEqualTo(3)
        owner.post("$admin/$id/archive")
        assertThat(student.get("/api/v1/cases/$id").status).isEqualTo(404)
        assertThat(student.get("/api/v1/cases/runs/$runId").status).isEqualTo(200)
    }

    @Test
    fun `protocolo mostra a evidência limitada, a página de cada dose e as fases estudadas`() {
        val owner = owner()
        val caseId = publish(owner, "CASO", draft("case", caseBody))
        val links = mapOf("itemIds" to listOf(caseId))
        val id = publish(owner, "PROTOCOLO", draft("protocol", protocolBody, links))
        val student = student()

        val card = student.get("/api/v1/protocols").body().items().first { it["id"].asString() == id }
        assertThat(card["limitedEvidence"].asBoolean()).isTrue()
        assertThat(card["studiedPhases"].asInt()).isZero()

        val view = student.get("/api/v1/protocols/$id").body()
        assertThat(view["notice"].asString()).contains("Não é prescrição")
        assertThat(view["body"]["evidence"]["note"].asString()).contains("falta estudo")
        val exercise = view["body"]["phases"][0]["exercises"][0]
        assertThat(exercise["parameters"][0]["refs"][0]["pageStart"].asInt()).isEqualTo(4)
        assertThat(view["extras"]["cases"][0]["id"].asString()).isEqualTo(caseId)

        val marked = student.put("/api/v1/protocols/$id/phases/fase-1", mapOf("studied" to true)).body()
        assertThat(marked["progress"][0]["number"].asInt()).isEqualTo(1)
        assertThat(student.put("/api/v1/protocols/$id/phases/fase-9", mapOf("studied" to true)).status).isEqualTo(404)
        assertThat(student().get("/api/v1/protocols/$id").body()["progress"].size()).isZero()
        val cleared = student.put("/api/v1/protocols/$id/phases/fase-1", mapOf("studied" to false)).body()
        assertThat(cleared["progress"].size()).isZero()

        // Protocolo não se abre pela porta dos casos, e nenhum dos dois é público.
        assertThat(student.get("/api/v1/cases/$id").status).isEqualTo(404)
        assertThat(newBrowser(mvc, json).get("/api/v1/protocols/$id").status).isEqualTo(401)
        owner.post("$admin/$id/archive")
        assertThat(student.get("/api/v1/protocols/$id").status).isEqualTo(404)
    }

    @Test
    fun `fonte, página e vínculo que não existem são recusados`() {
        val owner = owner()
        val id = create(owner, "PROTOCOLO")
        val unknown =
            mapOf("condition" to mapOf("text" to "x", "refs" to listOf(page(3) + ("sourceId" to "inventada"))))
        assertThat(owner.put("$admin/$id/draft", draft("protocol", unknown)).code()).isEqualTo("FONTE_DESCONHECIDA")
        val beyond = mapOf("condition" to cited("x", 9_999))
        assertThat(owner.put("$admin/$id/draft", draft("protocol", beyond)).code()).isEqualTo("PAGINA_INVALIDA")
        listOf(
            mapOf("questionIds" to listOf("nao-existe")),
            mapOf("diagramIds" to listOf("nao-existe")),
            mapOf("itemIds" to listOf(id)),
        ).forEach {
            assertThat(owner.put("$admin/$id/draft", draft("protocol", protocolBody, it)).code())
                .isEqualTo("VINCULO_INVALIDO")
        }
    }

    @Test
    fun `questões ligadas a um caso viram prática só com elas`() {
        val owner = owner()
        val ids = (1..2).map { n ->
            val question = owner.post(
                "/api/v1/admin/questions",
                mapOf("type" to "VERDADEIRO_FALSO"),
            ).body()["id"].asString()
            owner.put(
                "/api/v1/admin/questions/$question/draft",
                mapOf(
                    "type" to "VERDADEIRO_FALSO",
                    "body" to mapOf("stem" to "afirmação clínica de teste $n", "statementTrue" to true),
                    "references" to listOf(page(3)),
                ),
            )
            question
        }
        owner.post("/api/v1/admin/questions/publish", mapOf("ids" to ids))
        val case = publish(owner, "CASO", draft("case", caseBody, mapOf("questionIds" to ids.take(1))))
        assertThat(owner.get("$admin/$case").body()["published"]["body"]["links"]["questionIds"].size()).isEqualTo(1)

        val attempt = student().post(
            "/api/v1/quiz/attempts",
            mapOf("id" to UUID.randomUUID().toString(), "mode" to "ESTUDO", "questionIds" to ids.take(1)),
        ).body()
        assertThat(attempt["questions"].items().map { it["stem"].asString() })
            .containsExactly("afirmação clínica de teste 1")
    }
}
