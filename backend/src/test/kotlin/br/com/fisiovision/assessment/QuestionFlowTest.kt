package br.com.fisiovision.assessment

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.Browser
import br.com.fisiovision.identity.newBrowser
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Banco de questões e tentativas de ponta a ponta. Todo texto aqui é de teste; nenhum vem das fontes.
 */
class QuestionFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "frase comprida de teste"
    private val admin = "/api/v1/admin"
    private val content = "/api/v1/admin/content"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun MockHttpServletResponse.code() = body()["code"]?.asString()

    /** O `map` do JsonNode do Jackson 3 não é o do Kotlin: lista antes de mapear. */
    private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun student(): Browser =
        newBrowser(mvc, json).apply { register("Aluno", "aluno-${UUID.randomUUID()}@exemplo.test", password, mailbox) }

    private fun later(duration: Duration, vararg browsers: Browser) {
        clock.advance(duration)
        browsers.forEach { assertThat(it.post("/api/v1/auth/refresh").status).isBetween(200, 299) }
    }

    // Estruturas que nenhum outro teste usa: o banco é o mesmo para todas as classes.
    @BeforeEach
    fun clean() {
        // Cada teste começa com o banco de questões vazio. As fichas de outros testes ficam.
        listOf("attempt_question", "quiz_attempt", "quiz_question", "quiz", "question_version", "question")
            .forEach { db.execute("delete from $it") }
    }

    private val choices = listOf(
        mapOf("text" to "alternativa A de teste", "correct" to true),
        mapOf("text" to "alternativa B de teste", "correct" to false),
        mapOf("text" to "alternativa C de teste", "correct" to false, "explanation" to "explicação de teste"),
    )

    private fun draft(choices: List<Map<String, Any>>, refs: Boolean = true) = mapOf(
        "type" to "ESCOLHA_UNICA",
        "body" to mapOf("stem" to "enunciado de teste", "choices" to choices),
        "conceptId" to "muscles--deltoide",
        "taxonomyId" to null,
        "difficulty" to "MEDIA",
        "references" to
            if (refs) {
                listOf(
                    mapOf("sourceId" to "demo-superior", "pageStart" to 40, "pageEnd" to 40),
                )
            } else {
                emptyList()
            },
    )

    /** Questão manual de escolha única, publicada: A certa, B e C erradas. */
    private fun publishedQuestion(owner: Browser): String {
        val id = owner.post("$admin/questions", mapOf("type" to "ESCOLHA_UNICA")).body()["id"].asString()
        assertThat(owner.put("$admin/questions/$id/draft", draft(choices)).status).isEqualTo(200)
        assertThat(
            owner.post("$admin/questions/publish", mapOf("ids" to listOf(id))).body()["published"].asInt(),
        ).isEqualTo(1)
        return id
    }

    private fun start(browser: Browser, body: Map<String, Any?>): MockHttpServletResponse =
        browser.post("/api/v1/quiz/attempts", mapOf("id" to UUID.randomUUID().toString()) + body)

    private fun keyOf(question: JsonNode, text: String) =
        question["choices"].first { it["text"].asString() == text }["key"].asString()

    private fun answer(browser: Browser, attempt: String, position: Int, choice: String) = browser.put(
        "/api/v1/quiz/attempts/$attempt/questions/$position",
        mapOf("response" to mapOf("choices" to listOf(choice))),
    )

    @Test
    fun `questão só vai ao ar com gabarito e fonte, e o aluno não vê o gabarito antes da hora`() {
        val owner = owner()
        val id = owner.post("$admin/questions", mapOf("type" to "ESCOLHA_UNICA")).body()["id"].asString()
        val saved = owner.put(
            "$admin/questions/$id/draft",
            draft(
                choices.map {
                    it + ("correct" to false)
                },
                refs = false,
            ),
        ).body()
        assertThat(saved["open"]["problems"].items().map { it.asString() })
            .contains("Marque exatamente uma alternativa certa.", "Cite fonte e página.")
        val refused = owner.post("$admin/questions/publish", mapOf("ids" to listOf(id)))
        assertThat(refused.status).isEqualTo(422)
        assertThat(refused.code()).isEqualTo("QUESTAO_INCOMPLETA")

        val student = student()
        assertThat(start(student, mapOf("mode" to "PROVA")).code()).isEqualTo("SEM_QUESTOES")

        owner.put("$admin/questions/$id/draft", draft(choices))
        owner.post("$admin/questions/publish", mapOf("ids" to listOf(id)))
        val attempt = start(student, mapOf("mode" to "PROVA")).body()
        val question = attempt["questions"][0]
        assertThat(question["stem"].asString()).isEqualTo("enunciado de teste")
        assertThat(question["feedback"].isNull).isTrue()
        val fields = question["choices"].items().map { it.propertyNames().toList().joinToString() }.toSet()
        assertThat(fields).containsExactly("key, text")
        assertThat(attempt.toString()).doesNotContain("explicação de teste")
        assertThat(question["structure"]["text"].asString()).isEqualTo("Deltoide")
    }

    @Test
    fun `a tentativa corrige pelo gabarito da versão que mostrou`() {
        val owner = owner()
        val id = publishedQuestion(owner)
        val student = student()
        val attempt = start(student, mapOf("mode" to "PROVA")).body()
        val attemptId = attempt["id"].asString()
        val oldRight = keyOf(attempt["questions"][0], "alternativa A de teste")

        // O dono troca o gabarito depois que a prova começou: B passa a ser a certa.
        owner.post("$admin/questions/$id/revision")
        owner.put("$admin/questions/$id/draft", draft(choices.mapIndexed { i, c -> c + ("correct" to (i == 1)) }))
        owner.post("$admin/questions/publish", mapOf("ids" to listOf(id)))

        assertThat(answer(student, attemptId, 1, oldRight).status).isEqualTo(200)
        val finished = student.post("/api/v1/quiz/attempts/$attemptId/finish").body()
        assertThat(finished["correct"].asInt()).isEqualTo(1)
        assertThat(finished["questions"][0]["feedback"]["correct"].asBoolean()).isTrue()

        // Tentativa nova usa a versão 2: a mesma alternativa agora está errada.
        val second = start(student, mapOf("mode" to "PROVA")).body()
        val secondId = second["id"].asString()
        answer(student, secondId, 1, keyOf(second["questions"][0], "alternativa A de teste"))
        assertThat(student.post("/api/v1/quiz/attempts/$secondId/finish").body()["correct"].asInt()).isZero()
        assertThat(
            (db.fetchValue("select count(distinct number) from attempt_question") as Number).toInt(),
        ).isEqualTo(2)
    }

    @Test
    fun `dá para treinar só com as questões de uma estrutura`() {
        publishedQuestion(owner())
        val student = student()
        assertThat(start(student, mapOf("mode" to "ESTUDO", "conceptId" to "muscles--deltoide")).status).isEqualTo(200)
        assertThat(start(student, mapOf("mode" to "ESTUDO", "conceptId" to "skeleton--femur")).code())
            .isEqualTo("SEM_QUESTOES")
        val available = { concept: String ->
            student.get("/api/v1/quiz/overview?estrutura=$concept").body()["available"].asInt()
        }
        assertThat(available("muscles--deltoide")).isEqualTo(1)
        assertThat(available("skeleton--femur")).isZero()
    }

    @Test
    fun `finalizar duas vezes, ou ao mesmo tempo, não muda a nota`() {
        publishedQuestion(owner())
        val student = student()
        val attempt = start(student, mapOf("mode" to "PROVA")).body()
        val attemptId = attempt["id"].asString()
        answer(student, attemptId, 1, keyOf(attempt["questions"][0], "alternativa A de teste"))

        val pool = Executors.newFixedThreadPool(4)
        val results = pool.invokeAll(
            (1..4).map {
                Callable { student.post("/api/v1/quiz/attempts/$attemptId/finish") }
            },
        )
            .map { it.get() }
        pool.shutdown()
        assertThat(results.map { it.status }.toSet()).containsExactly(200)
        assertThat(results.map { it.body()["finishedAt"].asString() }.toSet()).hasSize(1)
        assertThat(results.map { it.body()["correct"].asInt() }.toSet()).containsExactly(1)

        later(Duration.ofMinutes(1), student)
        val again = student.post("/api/v1/quiz/attempts/$attemptId/finish").body()
        assertThat(again["finishedAt"].asString()).isEqualTo(results.first().body()["finishedAt"].asString())
        val late = answer(student, attemptId, 1, keyOf(attempt["questions"][0], "alternativa B de teste"))
        assertThat(late.status).isEqualTo(409)
        assertThat(late.code()).isEqualTo("TENTATIVA_FINALIZADA")
        assertThat(student.post("/api/v1/quiz/attempts/$attemptId/finish").body()["correct"].asInt()).isEqualTo(1)
    }

    @Test
    fun `prova interrompida é retomada com as respostas, e o tempo vencido fecha a prova`() {
        publishedQuestion(owner())
        val student = student()
        val attempt = start(student, mapOf("mode" to "PROVA", "timeLimitMin" to 5)).body()
        val attemptId = attempt["id"].asString()
        val wrong = keyOf(attempt["questions"][0], "alternativa B de teste")
        answer(student, attemptId, 1, wrong)

        // Fecha a aba e volta: a resposta está lá, e a prova continua aberta.
        later(Duration.ofMinutes(2), student)
        val resumed = student.get("/api/v1/quiz/attempts/$attemptId").body()
        assertThat(resumed["finishedAt"].isNull).isTrue()
        assertThat(resumed["questions"][0]["response"]["choices"][0].asString()).isEqualTo(wrong)
        assertThat(
            student.get("/api/v1/quiz/overview").body()["open"].items().map {
                it["id"].asString()
            },
        ).contains(attemptId)

        later(Duration.ofMinutes(4), student)
        val late = answer(student, attemptId, 1, keyOf(attempt["questions"][0], "alternativa A de teste"))
        assertThat(late.status).isEqualTo(409)
        assertThat(late.code()).isEqualTo("TEMPO_ESGOTADO")
        val closed = student.get("/api/v1/quiz/attempts/$attemptId").body()
        assertThat(closed["finishReason"].asString()).isEqualTo("TEMPO")
        assertThat(closed["finishedAt"].asString()).isEqualTo(closed["deadlineAt"].asString())
        assertThat(closed["correct"].asInt()).isZero()
    }

    @Test
    fun `modo estudo mostra a correção na hora e não deixa trocar a resposta`() {
        publishedQuestion(owner())
        val student = student()
        val attempt = start(student, mapOf("mode" to "ESTUDO")).body()
        val attemptId = attempt["id"].asString()
        val wrong = keyOf(attempt["questions"][0], "alternativa C de teste")

        val checked = answer(student, attemptId, 1, wrong).body()
        assertThat(checked["feedback"]["correct"].asBoolean()).isFalse()
        assertThat(checked["feedback"]["choices"].first { it["key"].asString() == wrong }["explanation"].asString())
            .isEqualTo("explicação de teste")
        assertThat(checked["feedback"]["sources"][0]["pageStart"].asInt()).isEqualTo(40)

        assertThat(answer(student, attemptId, 1, wrong).status).isEqualTo(200)
        val changed = answer(student, attemptId, 1, keyOf(attempt["questions"][0], "alternativa A de teste"))
        assertThat(changed.status).isEqualTo(409)
        assertThat(changed.code()).isEqualTo("JA_RESPONDIDA")

        // A errada entra na revisão de erros e pode ser refeita.
        assertThat(student.get("/api/v1/quiz/overview").body()["missed"].asInt()).isEqualTo(1)
        val redo = start(student, mapOf("mode" to "ESTUDO", "onlyMissed" to true)).body()
        assertThat(redo["title"].asString()).isEqualTo("Refazer as erradas")
        assertThat(redo["total"].asInt()).isEqualTo(1)
    }

    @Test
    fun `ninguém lê nem responde a tentativa de outra pessoa, e repetir o início devolve a mesma`() {
        publishedQuestion(owner())
        val student = student()
        val id = UUID.randomUUID().toString()
        val first = student.post("/api/v1/quiz/attempts", mapOf("id" to id, "mode" to "PROVA")).body()
        val again = student.post("/api/v1/quiz/attempts", mapOf("id" to id, "mode" to "PROVA")).body()
        assertThat(again["startedAt"].asString()).isEqualTo(first["startedAt"].asString())
        assertThat(db.fetchCount(db.selectFrom("quiz_attempt").where("id = ?", id))).isEqualTo(1)

        val intruder = student()
        assertThat(intruder.get("/api/v1/quiz/attempts/$id").status).isEqualTo(404)
        assertThat(answer(intruder, id, 1, "c1").status).isEqualTo(404)
        assertThat(intruder.post("/api/v1/quiz/attempts/$id/finish").status).isEqualTo(404)
        val stolen = intruder.post("/api/v1/quiz/attempts", mapOf("id" to id, "mode" to "PROVA"))
        assertThat(stolen.status).isEqualTo(409)
        assertThat(stolen.contentAsString).doesNotContain("enunciado de teste")
    }

    @Test
    fun `simulado do dono abre em modo prova com as questões dele, e a exportação traz as tentativas`() {
        val owner = owner()
        val questionId = publishedQuestion(owner)
        val quiz = owner.post("$admin/quizzes", mapOf("title" to "Simulado de teste")).body()["id"].asString()
        owner.put(
            "$admin/quizzes/$quiz",
            mapOf(
                "title" to "Simulado de teste",
                "description" to null,
                "timeLimitMin" to 30,
                "questionIds" to listOf(questionId),
            ),
        )
        val student = student()
        assertThat(student.get("/api/v1/quiz/overview").body()["quizzes"].size()).isZero()
        assertThat(owner.post("$admin/quizzes/$quiz/publish").status).isEqualTo(200)
        val card = student.get("/api/v1/quiz/overview").body()["quizzes"][0]
        assertThat(card["title"].asString()).isEqualTo("Simulado de teste")
        assertThat(card["questions"].asInt()).isEqualTo(1)

        val attempt = start(student, mapOf("quizId" to quiz)).body()
        assertThat(attempt["mode"].asString()).isEqualTo("PROVA")
        assertThat(attempt["deadlineAt"].isNull).isFalse()
        student.post("/api/v1/quiz/attempts/${attempt["id"].asString()}/finish")

        val exported = student.post("/api/v1/me/export", mapOf("password" to password)).body()
        assertThat(exported.toString()).contains("questionarios", "Simulado de teste")
        assertThat(student.get("/api/v1/quiz/stats").body()["answered"].asInt()).isEqualTo(1)
    }

    @Test
    fun `questão gerada da ficha usa o texto publicado de outras estruturas como alternativa errada`() {
        val owner = owner()
        val target = "muscles--abductor-hallucis"
        val texts = mapOf(
            target to "ramo zeta do plexo imaginário",
            "muscles--abductor-pollicis-brevis" to "tronco ômega fictício",
            "muscles--abductor-pollicis-longus" to "fibra kappa inventada",
            "muscles--anconeus-muscle" to "filete sigma hipotético",
            // Parecida com a certa: não pode virar alternativa errada.
            "muscles--adductor-minimus" to "ramo zeta do plexo imaginário (variação)",
        )
        texts.forEach { (concept, text) -> publishFicha(owner, concept, mapOf("inervacao" to text)) }
        owner.post("$admin/questions/generate")

        val summary = owner.get("$admin/questions?state=RASCUNHO").body()
            .first { it["origin"].asString() == "FICHA" && it["conceptId"].asString() == target }
        val name = summary["structure"]["text"].asString()
        val question = owner.get("$admin/questions/${summary["id"].asString()}").body()
        val body = question["open"]["body"]
        assertThat(question["field"].asString()).isEqualTo("INERVACAO")
        assertThat(body["stem"].asString()).isEqualTo("$name: qual é a inervação?")
        assertThat(body["choices"].filter { it["correct"].asBoolean() }.map { it["text"].asString() })
            .containsExactly("ramo zeta do plexo imaginário")
        val wrong = body["choices"].filterNot { it["correct"].asBoolean() }
        assertThat(wrong).hasSizeBetween(2, 3)
        assertThat(wrong.map { it["text"].asString() }).doesNotContain("ramo zeta do plexo imaginário (variação)")
        assertThat(wrong.map { it["explanation"].asString() }).allMatch { it.startsWith("Na ficha de ") }
        assertThat(question["open"]["problems"].size()).isZero()
        assertThat(question["open"]["references"].items().map { it["pageStart"].asInt() }).contains(20)

        // Corrigir a ficha prepara versão nova da questão publicada; a publicada fica no ar.
        val id = question["id"].asString()
        owner.post("$admin/questions/publish", mapOf("ids" to listOf(id)))
        publishFicha(owner, target, mapOf("inervacao" to "ramo zeta do plexo imaginário, corrigido"))
        val revised = owner.get("$admin/questions/$id").body()
        assertThat(revised["published"]["number"].asInt()).isEqualTo(1)
        assertThat(revised["open"]["body"]["choices"].first { it["correct"].asBoolean() }["text"].asString())
            .isEqualTo("ramo zeta do plexo imaginário, corrigido")
    }

    private fun publishFicha(owner: Browser, concept: String, fields: Map<String, String>) {
        val existing = db.fetchValue("select id from content_item where concept_id = ?", concept) as String?
        val id = if (existing == null) {
            owner.post("$content/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        } else {
            owner.post("$content/items/$existing/revision")
            existing
        }
        val references = fields.keys.map {
            mapOf(
                "field" to it,
                "sourceId" to "demo-inferior",
                "pageStart" to 20,
                "pageEnd" to 20,
            )
        }
        assertThat(
            owner.put("$content/items/$id/draft", mapOf("fields" to fields, "references" to references)).status,
        ).isEqualTo(200)
        assertThat(owner.post("$content/items/$id/publish", mapOf("contentChange" to false)).status).isEqualTo(204)
    }
}
