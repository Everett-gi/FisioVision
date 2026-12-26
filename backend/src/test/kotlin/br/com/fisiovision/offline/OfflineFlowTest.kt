package br.com.fisiovision.offline

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.Browser
import br.com.fisiovision.identity.newBrowser
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** O app sem internet: o que ele leva, o que devolve, e o que acontece com quem tenta burlar. Textos de teste. */
class OfflineFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "frase comprida de teste"
    private val admin = "/api/v1/admin"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(getContentAsString(Charsets.UTF_8))

    private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun student(): Browser =
        newBrowser(mvc, json).apply { register("Aluno", "aluno-${UUID.randomUUID()}@exemplo.test", password, mailbox) }

    private fun id() = UUID.randomUUID().toString()

    private fun ago(duration: Duration): String = clock.instant().minus(duration).toString()

    private fun sync(browser: Browser, vararg parts: Pair<String, Any?>, sentAt: Instant = clock.instant()) =
        browser.post("/api/v1/offline/sync", mapOf("sentAt" to sentAt.toString()) + parts)

    private fun status(answer: MockHttpServletResponse, part: String): List<String> {
        assertThat(answer.status).`as`(answer.contentAsString).isEqualTo(200)
        return answer.body()[part].items().map { it["status"].asString() }
    }

    /** Muitas contas novas do mesmo endereço batem no limite de cadastro, que é por hora. O relógio dos testes não anda só. */
    @AfterEach
    fun nextHour() = clock.advance(Duration.ofHours(2))

    @BeforeEach
    fun clean() {
        nextHour()
        db.execute("update flashcard set state = 'ARQUIVADO'")
        listOf("attempt_question", "quiz_attempt", "quiz_question", "quiz", "question_version", "question")
            .forEach { db.execute("delete from $it") }
    }

    /** Um cartão no ar, tirado de uma ficha de teste. */
    private fun card(owner: Browser): String {
        val concept = "muscles--supraespinal"
        val known = db.fetchValue("select id from content_item where concept_id = ?", concept) as String?
        val item = known?.also { owner.post("$admin/content/items/$it/revision") }
            ?: owner.post("$admin/content/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        val ref = mapOf("field" to "origem", "sourceId" to "demo-superior", "pageStart" to 40, "pageEnd" to 40)
        owner.put(
            "$admin/content/items/$item/draft",
            mapOf("fields" to mapOf("origem" to "origem de teste"), "references" to listOf(ref)),
        )
        assertThat(owner.post("$admin/content/items/$item/publish", mapOf("contentChange" to false)).status)
            .isEqualTo(204)
        val card = owner.get("$admin/content/cards").body().items()
            .first { it["itemId"].asString() == item && it["field"].asString() == "ORIGEM" }["id"].asString()
        owner.post("$admin/content/cards/publish", mapOf("ids" to listOf(card)))
        return card
    }

    private fun question(owner: Browser, stem: String, publish: Boolean = true): String {
        val id = owner.post("$admin/questions", mapOf("type" to "ESCOLHA_UNICA")).body()["id"].asString()
        val draft = mapOf(
            "type" to "ESCOLHA_UNICA",
            "body" to mapOf(
                "stem" to stem,
                "choices" to listOf(
                    mapOf("text" to "certa", "correct" to true),
                    mapOf("text" to "errada", "correct" to false),
                ),
            ),
            "conceptId" to "muscles--deltoide",
            "references" to listOf(mapOf("sourceId" to "demo-superior", "pageStart" to 40, "pageEnd" to 40)),
        )
        assertThat(owner.put("$admin/questions/$id/draft", draft).status).isEqualTo(200)
        if (publish) owner.post("$admin/questions/publish", mapOf("ids" to listOf(id)))
        return id
    }

    private fun content(browser: Browser) = browser.get("/api/v1/offline/content").body()

    private fun progress(browser: Browser) = browser.get("/api/v1/offline/progress").body()

    private fun review(card: String, at: String, rating: String = "BOM", id: String = id()) = mapOf(
        "id" to id,
        "cardId" to card,
        "sessionId" to "sessao-sem-internet",
        "contentRevision" to 1,
        "rating" to rating,
        "durationMs" to 3_000,
        "at" to at,
    )

    @Test
    fun `sem conta nada sai, e o pacote só leva o que está no ar`() {
        val owner = owner()
        val card = card(owner)
        val live = question(owner, "questão no ar")
        question(owner, "RASCUNHO SECRETO", publish = false)
        val visitor = newBrowser(mvc, json)
        listOf("content", "progress").forEach {
            assertThat(visitor.get("/api/v1/offline/$it").status).isEqualTo(401)
        }
        assertThat(sync(visitor).status).isEqualTo(401)

        val student = student()
        val answer = student.get("/api/v1/offline/content")
        val pack = answer.body()
        assertThat(pack["cards"].items().map { it["id"].asString() }).containsExactly(card)
        assertThat(pack["questions"].items().map { it["id"].asString() }).containsExactly(live)
        assertThat(pack["fichas"].items().map { it["conceptId"].asString() }).contains("muscles--supraespinal")
        assertThat(pack.toString()).doesNotContain("RASCUNHO SECRETO")
        assertThat(answer.getHeader("Cache-Control")).isEqualTo("no-store")

        val tag = answer.getHeader("ETag")!!
        assertThat(student.get("/api/v1/offline/content", "If-None-Match" to tag).status).isEqualTo(304)
        question(owner, "outra questão no ar")
        assertThat(student.get("/api/v1/offline/content", "If-None-Match" to tag).status).isEqualTo(200)

        val greedy = List(31) { student.get("/api/v1/offline/content").status }
        assertThat(greedy.last()).isEqualTo(429)
        assertThat(student().get("/api/v1/offline/content").status).`as`("o limite é de cada conta").isEqualTo(200)
    }

    @Test
    fun `resposta sem internet entra com a hora em que foi dada, uma vez só, e o cartão segue dali`() {
        val card = card(owner())
        val student = student()
        val first = review(card, ago(Duration.ofHours(50)))
        val second = review(card, ago(Duration.ofHours(2)), "FACIL")
        // Fora de ordem de propósito: quem manda é a hora.
        assertThat(status(sync(student, "reviews" to listOf(second, first)), "reviews")).containsOnly("GRAVADO")
        assertThat(status(sync(student, "reviews" to listOf(first, second)), "reviews")).containsOnly("REPETIDO")

        val copy = progress(student)["study"]
        assertThat(copy["reviews"].items().map { it["rating"].asInt() }).containsExactly(3, 4)
        assertThat(copy["reviews"].items().map { it["studyDay"].asString() }.toSet()).hasSize(2)
        assertThat(copy["cards"][0]["reviews"].asInt()).isEqualTo(2)
        assertThat(copy["cards"][0]["lastReviewAt"].asString().take(19)).isEqualTo((second["at"] as String).take(19))
        assertThat(copy["cards"][0]["dueAt"].asString()).isGreaterThan(clock.instant().toString())
        assertThat(student.get("/api/v1/study/next").body()["card"].isNull).isTrue()
    }

    @Test
    fun `dois aparelhos, o mesmo cartão, contam os dois na ordem do tempo, e o atrasado não volta o relógio`() {
        val card = card(owner())
        val student = student()
        assertThat(status(sync(student, "reviews" to listOf(review(card, ago(Duration.ofHours(3))))), "reviews"))
            .containsExactly("GRAVADO")
        val sent = listOf(review(card, ago(Duration.ofHours(1))), review(card, ago(Duration.ofHours(9))))
        assertThat(status(sync(student, "reviews" to sent), "reviews")).containsExactlyInAnyOrder("GRAVADO", "SUPERADO")
        assertThat(progress(student)["study"]["cards"][0]["reviews"].asInt()).isEqualTo(2)
    }

    @Test
    fun `relógio errado do aparelho é acertado, e data absurda não passa de agora`() {
        val card = card(owner())
        val student = student()
        val wrong = clock.instant().plus(Duration.ofDays(400))
        val done = review(card, wrong.minus(Duration.ofHours(1)).toString())
        assertThat(
            status(sync(student, "reviews" to listOf(done), sentAt = wrong), "reviews"),
        ).containsExactly("GRAVADO")
        val at = Instant.parse(progress(student)["study"]["cards"][0]["lastReviewAt"].asString())
        assertThat(Duration.between(at, clock.instant()).toMinutes()).isBetween(59, 61)

        val other = student()
        listOf("+999999999-12-31T23:59:59Z", "-999999999-01-01T00:00:00Z").forEach {
            assertThat(status(sync(other, "reviews" to listOf(review(card, it))), "reviews")).hasSize(1)
        }
        val last = Instant.parse(progress(other)["study"]["cards"][0]["lastReviewAt"].asString())
        assertThat(last).isBeforeOrEqualTo(clock.instant())
    }

    @Test
    fun `ninguém grava na conta de outra pessoa nem descobre o que é dela`() {
        val card = card(owner())
        val victim = student()
        val mine = review(card, ago(Duration.ofHours(2)))
        sync(victim, "reviews" to listOf(mine))
        val before = progress(victim)["study"].toString()

        val intruder = student()
        val stolen = review(card, ago(Duration.ofHours(1)), "ERREI", mine["id"] as String) +
            ("userId" to victim.me()["id"])
        assertThat(status(sync(intruder, "reviews" to listOf(stolen)), "reviews")).containsExactly("RECUSADO")
        assertThat(progress(victim)["study"].toString()).isEqualTo(before)
        assertThat(progress(intruder)["study"]["cards"].items()).isEmpty()
    }

    private fun line(question: JsonNode, choice: String?, at: String?) = mapOf(
        "questionId" to question["id"].asString(),
        "number" to question["number"].asInt(),
        "choices" to question["body"]["choices"].items().map { it["key"].asString() }.reversed(),
        "response" to choice?.let { text ->
            val key = question["body"]["choices"].items().first { it["text"].asString() == text }["key"].asString()
            mapOf("choices" to listOf(key))
        },
        "answeredAt" to at,
        // O aparelho não dá nota: isto precisa ser ignorado.
        "correct" to true,
    )

    private fun attempt(questions: List<Map<String, Any?>>, finished: Boolean, id: String = id()) = mapOf(
        "id" to id,
        "title" to "Prática rápida",
        "mode" to "PROVA",
        "startedAt" to ago(Duration.ofHours(3)),
        "finishedAt" to if (finished) ago(Duration.ofHours(2)) else null,
        "correct" to 99,
        "questions" to questions,
    )

    @Test
    fun `a prova feita sem internet é corrigida pelo servidor, e a nota mandada não conta`() {
        val owner = owner()
        question(owner, "primeira")
        question(owner, "segunda")
        val student = student()
        val bank = content(student)["questions"].items()
        val at = ago(Duration.ofMinutes(150))
        val sent = attempt(listOf(line(bank[0], "certa", at), line(bank[1], "errada", at)), finished = true)
        assertThat(status(sync(student, "attempts" to listOf(sent)), "attempts")).containsExactly("GRAVADO")
        assertThat(status(sync(student, "attempts" to listOf(sent)), "attempts")).containsExactly("REPETIDO")

        val view = student.get("/api/v1/quiz/attempts/${sent["id"]}").body()
        assertThat(view["correct"].asInt()).isEqualTo(1)
        assertThat(view["total"].asInt()).isEqualTo(2)
        assertThat(view["finishReason"].asString()).isEqualTo("ALUNO")
        assertThat(view["questions"].items().map { it["feedback"]["correct"].asBoolean() }).containsExactly(true, false)
        assertThat(progress(student)["assessment"]["attempts"][0]["correct"].asInt()).isEqualTo(1)
        assertThat(student().get("/api/v1/quiz/attempts/${sent["id"]}").status).isEqualTo(404)
    }

    @Test
    fun `prova começada com internet continua sem ela`() {
        val owner = owner()
        question(owner, "única")
        val student = student()
        val id = id()
        student.post("/api/v1/quiz/attempts", mapOf("id" to id, "mode" to "PROVA"))
        val copy = progress(student)["assessment"]["attempts"][0]
        val bank = content(student)["questions"].items()
        assertThat(copy["questions"][0]["questionId"].asString()).isEqualTo(bank[0]["id"].asString())
        val sent = attempt(listOf(line(bank[0], "certa", ago(Duration.ZERO))), finished = false, id)
        assertThat(status(sync(student, "attempts" to listOf(sent)), "attempts")).containsExactly("GRAVADO")
        assertThat(student.get("/api/v1/quiz/attempts/$id").body()["answered"].asInt()).isEqualTo(1)
        assertThat(student.post("/api/v1/quiz/attempts/$id/finish").body()["correct"].asInt()).isEqualTo(1)
    }

    @Test
    fun `tentativa inventada não vira porta para ler rascunho nem para gravar lixo`() {
        val owner = owner()
        question(owner, "no ar")
        val secret = question(owner, "RASCUNHO SECRETO", publish = false)
        val student = student()
        val bank = content(student)["questions"].items()[0]
        val draft = mapOf("questionId" to secret, "number" to 1, "choices" to listOf("a", "b"))
        val good = line(bank, null, null)
        val bad = listOf(
            listOf(draft),
            listOf(good + ("number" to 77)),
            listOf(good + ("choices" to listOf("x", "y"))),
            listOf(good + ("response" to mapOf("choices" to listOf("chave-que-nao-existe")))),
            listOf(good, good),
        ).map { attempt(it, finished = true) }
        assertThat(status(sync(student, "attempts" to bad), "attempts")).containsOnly("RECUSADO")
        assertThat(student.get("/api/v1/quiz/attempts").body().items()).isEmpty()
        assertThat(progress(student).toString()).doesNotContain("SECRETO")

        val tooMany = List(301) { review("cartao", ago(Duration.ZERO)) }
        assertThat(sync(student, "reviews" to tooMany).status).isEqualTo(400)
        assertThat(sync(student, "attempts" to listOf(attempt(emptyList(), true))).status).isEqualTo(400)
        val noCsrf = student.post("/api/v1/offline/sync", mapOf("sentAt" to clock.instant().toString()), csrf = false)
        assertThat(noCsrf.status).isEqualTo(403)
    }

    @Test
    fun `limite diário mudado sem internet respeita o plano`() {
        val student = student()
        val free = mapOf("newPerDay" to 5, "reviewsPerDay" to 50)
        assertThat(sync(student, "settings" to free).body()["settings"].asString()).isEqualTo("GRAVADO")
        assertThat(progress(student)["study"]["settings"]["newPerDay"].asInt()).isEqualTo(5)
        val paid = mapOf("newPerDay" to 150, "reviewsPerDay" to 50)
        assertThat(sync(student, "settings" to paid).body()["settings"].asString()).isEqualTo("RECUSADO")
    }
}
