package br.com.fisiovision.study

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
import java.time.Instant
import java.util.UUID
import java.util.concurrent.Callable
import java.util.concurrent.Executors

/**
 * Ciclo inteiro: ficha publicada → cartão em rascunho → dono publica → aluno estuda → agendamento.
 * Os textos das fichas aqui são de teste; nenhum vem das fontes.
 */
class StudyFlowTest(
    private val mvc: MockMvc,
    private val json: JsonMapper,
    private val db: DSLContext,
    private val store: ReviewStore,
) : IntegrationTest() {
    private val password = "frase comprida de teste"
    private val admin = "/api/v1/admin/content"

    private fun MockHttpServletResponse.body(): JsonNode = json.readTree(contentAsString)

    private fun MockHttpServletResponse.code() = body()["code"]?.asString()

    private fun owner(): Browser = newBrowser(mvc, json).apply {
        if (login("primeira-admin@exemplo.test", password).status != 204) {
            register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
    }

    private fun student(): Browser =
        newBrowser(mvc, json).apply { register("Aluno", "aluno-${UUID.randomUUID()}@exemplo.test", password, mailbox) }

    private fun ref(field: String, source: String, page: Int) =
        mapOf("field" to field, "sourceId" to source, "pageStart" to page, "pageEnd" to page)

    /** Publica uma ficha com os campos dados, todos citando a mesma página. */
    private fun publishFicha(
        owner: Browser,
        concept: String,
        source: String,
        page: Int,
        fields: Map<String, String>,
        contentChange: Boolean = false,
    ): String {
        val existing = db.fetchValue("select id from content_item where concept_id = ?", concept) as String?
        val id = if (existing == null) {
            owner.post("$admin/fichas", mapOf("conceptId" to concept)).body()["id"].asString()
        } else {
            owner.post("$admin/items/$existing/revision")
            existing
        }
        val draft = mapOf("fields" to fields, "references" to fields.keys.map { ref(it, source, page) })
        assertThat(owner.put("$admin/items/$id/draft", draft).status).isEqualTo(200)
        assertThat(
            owner.post("$admin/items/$id/publish", mapOf("contentChange" to contentChange)).status,
        ).isEqualTo(204)
        return id
    }

    private fun cardsOf(owner: Browser, itemId: String): List<JsonNode> =
        owner.get("$admin/cards").body().filter { it["itemId"].asString() == itemId }

    private fun next(browser: Browser, query: String = "") = browser.get("/api/v1/study/next$query").body()

    private fun answer(
        browser: Browser,
        next: JsonNode,
        rating: String,
        id: String = UUID.randomUUID().toString(),
        session: String = "sessao-de-teste",
    ) = browser.post(
        "/api/v1/study/reviews",
        mapOf(
            "id" to id,
            "cardId" to next["card"]["id"].asString(),
            "sessionId" to session,
            "rating" to rating,
            "ordinal" to next["ordinal"].asInt(),
            "durationMs" to 4_000,
        ),
    )

    /** Adianta o relógio e renova a sessão de cada navegador, como a página faz quando o token de 10 minutos vence. */
    private fun later(duration: Duration, vararg browsers: Browser) {
        clock.advance(duration)
        browsers.forEach { assertThat(it.post("/api/v1/auth/refresh").status).isBetween(200, 299) }
    }

    @BeforeEach
    fun clean() {
        // Cada teste começa sem cartão no ar; o histórico de outros testes fica, como ficaria em produção.
        db.execute("update flashcard set state = 'ARQUIVADO'")
    }

    @Test
    fun `dá para estudar um sistema só, e o tipo de cartão segue o sistema`() {
        val owner = owner()
        val muscle = publishFicha(owner, "muscles--supraespinal", "demo-superior", 40, mapOf("origem" to "um osso"))
        val nerve = publishFicha(owner, "nerves--ulnar-nerve", "demo-superior", 41, mapOf("lesao" to "mão em garra"))
        // Outro teste pode ter deixado cartão de campo que esta versão da ficha não tem.
        val cards = (cardsOf(owner, muscle) + cardsOf(owner, nerve)).filter { it["ready"].asBoolean() }
        owner.post("$admin/cards/publish", mapOf("ids" to cards.map { it["id"].asString() }))
        val student = student()
        val overview = student.get("/api/v1/study/overview?sistema=nervoso").body()
        assertThat(overview["total"].asInt()).isEqualTo(1)
        val systems = overview["options"]["systems"].toList().map { it["id"].asString() }
        assertThat(systems).containsExactlyInAnyOrder("muscular", "nervoso")
        assertThat(overview["options"]["fields"].toList().map { it["field"].asString() }).containsExactly("LESAO")
        val card = next(student, "?sistema=nervoso")["card"]
        assertThat(card["question"].asString()).isEqualTo("O que acontece na lesão?")
        assertThat(card["answer"].asString()).isEqualTo("mão em garra")
    }

    @Test
    fun `no plano grátis estuda-se o dia, e no pago dá para adiantar os próximos dias`() {
        val owner = owner()
        val item = publishFicha(
            owner,
            "muscles--supraespinal",
            "demo-superior",
            40,
            mapOf("origem" to "origem de teste", "insercao" to "inserção de teste"),
        )
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        val id = student.get("/api/v1/me").body()["id"].asString()
        fun settings(newPerDay: Int) =
            student.put("/api/v1/study/settings", mapOf("newPerDay" to newPerDay, "reviewsPerDay" to 200))
        fun plan() = student.get("/api/v1/me").body()["plan"]["plan"].asString()

        assertThat(plan()).isEqualTo("GRATUITO")
        assertThat(settings(21).code()).isEqualTo("LIMITE_DO_PLANO")
        assertThat(settings(1).status).isEqualTo(200)
        answer(student, next(student), "FACIL")
        assertThat(next(student)["card"].isNull).`as`("o novo de hoje já foi").isTrue()
        val blocked = student.get("/api/v1/study/next?adiantar=1")
        assertThat(blocked.status).isEqualTo(403)
        assertThat(blocked.code()).isEqualTo("PLANO_PAGO")

        val paid = mapOf("plan" to "PAGO", "paidUntil" to clock.instant().plus(Duration.ofDays(2)).toString())
        assertThat(student.put("/api/v1/admin/users/$id/plan", paid).status).isEqualTo(403)
        assertThat(owner.put("/api/v1/admin/users/$id/plan", paid).status).isEqualTo(204)
        assertThat(plan()).isEqualTo("PAGO")
        val ahead = next(student, "?adiantar=1")
        assertThat(ahead["due"]["kind"].asString()).`as`("o novo de amanhã").isEqualTo("NOVO")
        assertThat(student.get("/api/v1/study/next?adiantar=8").code()).isEqualTo("ADIANTAR_INVALIDO")
        assertThat(settings(50).status).isEqualTo(200)

        // Venceu: volta ao grátis sozinho, e o limite salvo no pago passa a valer até o do grátis.
        later(Duration.ofDays(3), student, owner)
        assertThat(plan()).isEqualTo("GRATUITO")
        assertThat(student.get("/api/v1/study/settings").body()["newPerDay"].asInt()).isEqualTo(20)
        assertThat(student.get("/api/v1/study/next?adiantar=1").status).isEqualTo(403)
    }

    @Test
    fun `cartão nasce como rascunho e só aparece para o aluno depois de publicado`() {
        val owner = owner()
        val item = publishFicha(
            owner,
            "muscles--biceps-braquial",
            "demo-superior",
            37,
            mapOf("origem" to "origem de teste", "insercao" to "inserção de teste", "observacao" to "nota de teste"),
        )
        val drafts = cardsOf(owner, item)
        assertThat(drafts.map { it["field"].asString() }).containsExactlyInAnyOrder("ORIGEM", "INSERCAO")
        assertThat(drafts.map { it["state"].asString() }.toSet()).containsExactly("RASCUNHO")
        assertThat(
            drafts.first {
                it["field"].asString() == "ORIGEM"
            }["answer"].asString(),
        ).isEqualTo("origem de teste")

        val student = student()
        assertThat(next(student)["card"].isNull).isTrue()

        val published = owner.post("$admin/cards/publish", mapOf("ids" to drafts.map { it["id"].asString() })).body()
        assertThat(published["published"].asInt()).isEqualTo(2)

        val card = next(student)
        assertThat(card["card"]["structure"]["text"].asString()).isEqualTo("Bíceps braquial")
        assertThat(card["card"]["question"].asString()).startsWith("Qual é a")
        assertThat(card["card"]["answer"].asString()).endsWith("de teste")
        assertThat(card["card"]["sources"][0]["pageStart"].asInt()).isEqualTo(37)
        assertThat(card["card"]["sources"][0]["title"].asString()).contains("membro superior")
        assertThat(card["due"]["kind"].asString()).isEqualTo("NOVO")
        assertThat(card["ordinal"].asInt()).isEqualTo(1)
        // Errei: 1 min; Difícil: entre os dois passos; Bom: 10 min; Fácil: dias, espalhados pelo fuzz.
        val seconds = card["answers"].iterator().asSequence().map { it["seconds"].asLong() }.toList()
        assertThat(seconds.take(3)).containsExactly(60L, 330L, 600L)
        assertThat(seconds[3]).isBetween(6 * 86_400L, 10 * 86_400L)
        assertThat(card["counts"]["new"].asInt()).isEqualTo(2)
    }

    @Test
    fun `a mesma resposta enviada duas vezes conta uma, e a segunda aba é recusada`() {
        val owner = owner()
        val item =
            publishFicha(owner, "muscles--adutor-longo", "demo-inferior", 11, mapOf("acao" to "ação de teste"))
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        val card = next(student)
        val id = UUID.randomUUID().toString()

        val first = answer(student, card, "BOM", id)
        assertThat(first.status).isEqualTo(200)
        assertThat(first.body()["repeated"].asBoolean()).isFalse()
        val again = answer(student, card, "BOM", id)
        assertThat(again.status).isEqualTo(200)
        assertThat(again.body()["repeated"].asBoolean()).isTrue()
        assertThat(again.body()["dueAt"].asString()).isEqualTo(first.body()["dueAt"].asString())

        val otherTab = answer(student, card, "FACIL")
        assertThat(otherTab.status).isEqualTo(409)
        assertThat(otherTab.code()).isEqualTo("CARTAO_JA_RESPONDIDO")

        val userId = student.me()["id"] as String
        assertThat(db.fetchCount(db.selectFrom("card_review").where("user_id = ?", userId))).isEqualTo(1)
        assertThat(
            (db.fetchValue("select reviews from card_progress where user_id = ?", userId) as Number).toInt(),
        ).isEqualTo(1)

        // Quem tenta reaproveitar o identificador de outra pessoa não fica sabendo de nada.
        val intruder = student()
        val stolen = answer(intruder, next(intruder), "BOM", id)
        assertThat(stolen.status).isEqualTo(409)
        assertThat(stolen.code()).isEqualTo("RESPOSTA_REPETIDA")
        assertThat(stolen.contentAsString).doesNotContain(userId)
    }

    @Test
    fun `envios simultâneos do mesmo cartão gravam uma resposta só`() {
        val owner = owner()
        val item =
            publishFicha(
                owner,
                "muscles--adutor-curto",
                "demo-inferior",
                12,
                mapOf("origem" to "origem de teste"),
            )
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        val card = next(student)
        val pool = Executors.newFixedThreadPool(6)
        val statuses = pool.invokeAll((1..6).map { Callable { answer(student, card, "BOM").status } }).map { it.get() }
        pool.shutdown()
        assertThat(statuses.count { it == 200 }).isEqualTo(1)
        assertThat(statuses.filter { it != 200 }).allMatch { it == 409 }
    }

    @Test
    fun `cada aluno tem o próprio agendamento, e o histórico recalcula o estado`() {
        val owner = owner()
        val item = publishFicha(
            owner,
            "muscles--biceps-femoral",
            "demo-inferior",
            17,
            mapOf("origem" to "origem de teste", "acao" to "ação de teste"),
        )
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val ana = student()
        val beto = student()

        repeat(6) { round ->
            val card = next(ana)
            if (card["card"].isNull) {
                later(Duration.ofMinutes(15), ana)
            } else {
                assertThat(answer(ana, card, if (round == 2) "ERREI" else "BOM").status).isEqualTo(200)
            }
        }
        val betoCard = next(beto)
        assertThat(betoCard["due"]["kind"].asString()).isEqualTo("NOVO")
        assertThat(betoCard["counts"]["new"].asInt()).isEqualTo(2)

        // Estado guardado = estado recalculado a partir das respostas, com os mesmos parâmetros.
        val anaId = ana.me()["id"] as String
        val history = store.history(anaId)
        assertThat(history).isNotEmpty()
        val progress = store.progress(anaId)
        for ((cardId, reviews) in history.groupBy { it.cardId }) {
            var memory = br.com.fisiovision.study.fsrs.Memory.NEW
            for (review in reviews) {
                val fsrs = store.scheduler(review.parametersId).fsrs
                memory = fsrs.review(
                    memory,
                    br.com.fisiovision.study.fsrs.Rating.entries[review.rating - 1],
                    Instant.parse(review.reviewedAt),
                    review.draw,
                )
            }
            val saved = progress.getValue(cardId)
            assertThat(memory.due).isEqualTo(Instant.parse(saved.dueAt))
            assertThat(memory.stability).isEqualTo(saved.stability)
            assertThat(memory.difficulty).isEqualTo(saved.difficulty)
            assertThat(memory.phase.name).isEqualTo(saved.phase)
        }
    }

    @Test
    fun `corrigir a ficha mantém o progresso, mudança de conteúdo recomeça o cartão sem apagar o histórico`() {
        val owner = owner()
        val concept = "muscles--adutor-magno"
        val item = publishFicha(owner, concept, "demo-inferior", 13, mapOf("inervacao" to "nervo de teste"))
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        val first = next(student)
        answer(student, first, "FACIL")
        val due = next(student)
        assertThat(due["card"].isNull).isTrue()

        publishFicha(owner, concept, "demo-inferior", 13, mapOf("inervacao" to "nervo de teste, com vírgula"))
        assertThat(next(student)["card"].isNull).isTrue()

        publishFicha(
            owner,
            concept,
            "demo-inferior",
            13,
            mapOf("inervacao" to "outro nervo de teste"),
            contentChange = true,
        )
        val reborn = next(student)
        assertThat(reborn["due"]["kind"].asString()).isEqualTo("NOVO")
        assertThat(reborn["card"]["answer"].asString()).isEqualTo("outro nervo de teste")
        assertThat(reborn["card"]["contentRevision"].asInt()).isEqualTo(2)
        assertThat(answer(student, reborn, "BOM").status).isEqualTo(200)

        val userId = student.me()["id"] as String
        val revisions = db.fetch(
            "select content_revision from card_review where user_id = ? order by reviewed_at",
            userId,
        )
        assertThat(revisions.map { (it[0] as Number).toInt() }).containsExactly(1, 2)
    }

    @Test
    fun `ficha arquivada tira o cartão do estudo, e o histórico continua`() {
        val owner = owner()
        val item =
            publishFicha(owner, "muscles--deltoide", "demo-superior", 28, mapOf("acao" to "ação de teste"))
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        answer(student, next(student), "BOM")
        assertThat(owner.post("$admin/items/$item/archive").status).isEqualTo(204)
        later(Duration.ofDays(20), student, owner)
        assertThat(next(student)["card"].isNull).isTrue()
        val userId = student.me()["id"] as String
        assertThat(db.fetchCount(db.selectFrom("card_review").where("user_id = ?", userId))).isEqualTo(1)
        assertThat(
            owner.get("$admin/cards").body().first {
                it["itemId"].asString() == item
            }["ready"].asBoolean(),
        ).isFalse()
    }

    @Test
    fun `limite de novos por dia vale até a virada das 4h no fuso do aluno`() {
        val owner = owner()
        val item = publishFicha(
            owner,
            "muscles--gracil",
            "demo-inferior",
            15,
            mapOf(
                "origem" to "a de teste",
                "insercao" to "b de teste",
                "acao" to "c de teste",
                "inervacao" to "d de teste",
            ),
        )
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        assertThat(
            student.put("/api/v1/study/settings", mapOf("newPerDay" to 2, "reviewsPerDay" to 100)).status,
        ).isEqualTo(200)
        assertThat(
            student.put("/api/v1/study/settings", mapOf("newPerDay" to 999, "reviewsPerDay" to 100)).status,
        ).isEqualTo(400)

        // Dois novos e acabou o dia.
        repeat(2) { answer(student, next(student), "FACIL") }
        val done = student.get("/api/v1/study/overview").body()
        assertThat(done["counts"]["new"].asInt()).isZero()
        assertThat(done["newToday"].asInt()).isEqualTo(2)
        assertThat(done["answeredToday"].asInt()).isEqualTo(2)

        // Um minuto antes das 4h em São Paulo ainda é o mesmo dia de estudo; logo depois, não.
        val rollover = StudyDays.end(clock.instant(), java.time.ZoneId.of("America/Sao_Paulo"))
        later(Duration.between(clock.instant(), rollover).minusMinutes(1), student)
        assertThat(student.get("/api/v1/study/overview").body()["counts"]["new"].asInt()).isZero()
        later(Duration.ofMinutes(2), student)
        assertThat(student.get("/api/v1/study/overview").body()["counts"]["new"].asInt()).isEqualTo(2)
    }

    @Test
    fun `estatísticas e exportação trazem o estudo de quem pede, e nada de outro aluno`() {
        val owner = owner()
        val item =
            publishFicha(
                owner,
                "muscles--semitendineo",
                "demo-inferior",
                18,
                mapOf("origem" to "origem de teste"),
            )
        owner.post("$admin/cards/publish", mapOf("ids" to cardsOf(owner, item).map { it["id"].asString() }))
        val student = student()
        answer(student, next(student), "ERREI", session = "sessao-da-ana")
        val stats = student.get("/api/v1/study/stats").body()
        assertThat(stats["days"].sumOf { it["answers"].asInt() }).isEqualTo(1)
        assertThat(stats["sessions"][0]["id"].asString()).isEqualTo("sessao-da-ana")
        assertThat(stats["sessions"][0]["again"].asInt()).isEqualTo(1)

        val other = student()
        assertThat(other.get("/api/v1/study/stats").body()["sessions"].size()).isZero()

        val export = student.post("/api/v1/me/export", mapOf("password" to password)).body()
        assertThat(export["estudo"]["respostas"].size()).isEqualTo(1)
        assertThat(export["estudo"]["respostas"][0]["rating"].asInt()).isEqualTo(1)
    }
}
