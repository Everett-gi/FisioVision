package br.com.fisiovision.identity

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.web.AuthCookies
import br.com.fisiovision.identity.web.CSRF_COOKIE
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.util.UUID

@ExtendWith(OutputCaptureExtension::class)
class AccountFlowTest(private val mvc: MockMvc, private val json: JsonMapper, private val db: DSLContext) :
    IntegrationTest() {
    private val password = "uma frase longa de teste"

    private fun email() = "aluno-${UUID.randomUUID()}@exemplo.test"

    private fun code(response: org.springframework.mock.web.MockHttpServletResponse) =
        json.readTree(response.contentAsString)["code"]?.asString()

    @Test
    fun `cadastro, confirmação com senha, sessão e saída`(output: CapturedOutput) {
        val browser = newBrowser(mvc, json)
        val email = email()
        browser.register("Ana", email, password, mailbox)

        assertThat(browser.cookies).containsKeys(AuthCookies.ACCESS, AuthCookies.REFRESH)
        val me = browser.me()
        assertThat(me["email"]).isEqualTo(email)
        assertThat(me["roles"] as List<*>).containsExactly("ALUNO")
        assertThat(me["permissions"] as List<*>).isEmpty()

        val refresh = browser.cookies[AuthCookies.REFRESH]!!
        assertThat(browser.post("/api/v1/auth/logout").status).isEqualTo(204)
        assertThat(browser.get("/api/v1/me").status).isEqualTo(401)
        assertThat(output.all).doesNotContain(refresh).doesNotContain(email)
    }

    @Test
    fun `link de confirmação sem a senha certa não ativa a conta`() {
        val browser = newBrowser(mvc, json)
        val email = email()
        val version = json.readTree(browser.get("/api/v1/auth/privacy-notice").contentAsString)["version"].asString()
        browser.post(
            "/api/v1/auth/register",
            mapOf(
                "name" to "B",
                "email" to email,
                "password" to password,
                "noticeVersion" to version,
            ),
        )
        val token = mailbox.last(email).token

        val wrong = browser.post(
            "/api/v1/auth/confirm-email",
            mapOf(
                "token" to token,
                "password" to "outra senha qualquer",
            ),
        )
        assertThat(wrong.status).isEqualTo(401)
        assertThat(browser.cookies).doesNotContainKey(AuthCookies.ACCESS)
        assertThat(
            browser.post("/api/v1/auth/confirm-email", mapOf("token" to token, "password" to password)).status,
        ).isEqualTo(204)
        assertThat(
            browser.post("/api/v1/auth/confirm-email", mapOf("token" to token, "password" to password)).status,
        ).isEqualTo(422)
    }

    @Test
    fun `e-mail cadastrado e e-mail desconhecido recebem a mesma resposta`() {
        val known = email()
        newBrowser(mvc, json).register("C", known, password, mailbox)
        val browser = newBrowser(mvc, json)
        val version = json.readTree(browser.get("/api/v1/auth/privacy-notice").contentAsString)["version"].asString()

        for (address in listOf(known, email())) {
            val register = browser.post(
                "/api/v1/auth/register",
                mapOf(
                    "name" to "X",
                    "email" to address,
                    "password" to password,
                    "noticeVersion" to version,
                ),
            )
            assertThat(register.status).isEqualTo(202)
            val login = browser.login(address, "senha errada demais")
            assertThat(login.status).isEqualTo(401)
            assertThat(code(login)).isEqualTo("CREDENCIAIS_INVALIDAS")
            assertThat(browser.post("/api/v1/auth/forgot-password", mapOf("email" to address)).status).isEqualTo(202)
        }
        assertThat(mailbox.last(known).subject).isEqualTo("Crie uma nova senha no fisionation")
    }

    @Test
    fun `dez senhas erradas travam o e-mail, exista a conta ou não`() {
        val known = email()
        newBrowser(mvc, json).register("D", known, password, mailbox)
        for (address in listOf(known, email())) {
            val browser = newBrowser(mvc, json)
            repeat(10) { assertThat(browser.login(address, "errada $it xxxxx").status).isEqualTo(401) }
            assertThat(browser.login(address, password).status).isEqualTo(429)
        }
    }

    @Test
    fun `refresh troca o token e o reuso derruba a sessão`() {
        val browser = newBrowser(mvc, json)
        browser.register("E", email(), password, mailbox)
        val first = browser.cookies[AuthCookies.REFRESH]!!

        assertThat(browser.post("/api/v1/auth/refresh").status).isEqualTo(204)
        val second = browser.cookies[AuthCookies.REFRESH]!!
        assertThat(second).isNotEqualTo(first)

        val thief = newBrowser(mvc, json)
        thief.cookies[AuthCookies.REFRESH] = first
        // Duas abas ao mesmo tempo: dentro de 10 segundos, só pede para repetir.
        assertThat(thief.post("/api/v1/auth/refresh").status).isEqualTo(409)
        clock.advance(Duration.ofSeconds(11))
        assertThat(thief.post("/api/v1/auth/refresh").status).isEqualTo(401)

        // O dono também perde: não dá para saber quem copiou.
        assertThat(browser.post("/api/v1/auth/refresh").status).isEqualTo(401)
        assertThat(browser.get("/api/v1/me").status).isEqualTo(401)
    }

    @Test
    fun `token de acesso vence em 10 minutos e o refresh renova`() {
        val browser = newBrowser(mvc, json)
        browser.register("F", email(), password, mailbox)
        clock.advance(Duration.ofMinutes(11))
        assertThat(browser.get("/api/v1/me").status).isEqualTo(401)
        assertThat(browser.post("/api/v1/auth/refresh").status).isEqualTo(204)
        assertThat(browser.get("/api/v1/me").status).isEqualTo(200)
    }

    @Test
    fun `pedido que muda dado sem token CSRF é recusado`() {
        val browser = newBrowser(mvc, json)
        val response = browser.post(
            "/api/v1/auth/login",
            mapOf("email" to email(), "password" to password),
            csrf = false,
        )
        assertThat(response.status).isEqualTo(403)
        assertThat(code(response)).isEqualTo("CSRF")
    }

    @Test
    fun `quem está logado também precisa do token CSRF para mudar dado`() {
        val browser = newBrowser(mvc, json).apply { register("Ana", email(), password, mailbox) }
        val limits = mapOf("newPerDay" to 5, "reviewsPerDay" to 50)
        val forged = browser.put("/api/v1/study/settings", limits, csrf = false)
        assertThat(forged.status).isEqualTo(403)
        assertThat(code(forged)).isEqualTo("CSRF")
        assertThat(browser.put("/api/v1/study/settings", limits).status).isEqualTo(200)

        // O código não muda a cada pedido: páginas pedem várias coisas juntas, e nenhuma pode chegar com um vencido.
        val answers = listOf(browser.get("/api/v1/me"), browser.get("/api/v1/study/settings"))
        assertThat(answers.mapNotNull { it.getCookie(CSRF_COOKIE) }).isEmpty()
    }

    @Test
    fun `senha fraca é recusada com explicação`() {
        val browser = newBrowser(mvc, json)
        val version = json.readTree(browser.get("/api/v1/auth/privacy-notice").contentAsString)["version"].asString()
        for (weak in listOf("curta", "1234567890", "aaaaaaaaaaaa")) {
            val response = browser.post(
                "/api/v1/auth/register",
                mapOf(
                    "name" to "G",
                    "email" to email(),
                    "password" to weak,
                    "noticeVersion" to version,
                ),
            )
            assertThat(code(response)).`as`(weak).isEqualTo("SENHA_FRACA")
        }
    }

    @Test
    fun `redefinir senha encerra todos os aparelhos e o link vale uma vez`() {
        val email = email()
        val phone = newBrowser(mvc, json).apply { register("H", email, password, mailbox) }
        val laptop = newBrowser(mvc, json).apply { login(email, password) }
        laptop.post("/api/v1/auth/forgot-password", mapOf("email" to email))
        val token = mailbox.last(email).token

        assertThat(
            laptop.post(
                "/api/v1/auth/reset-password",
                mapOf(
                    "token" to token,
                    "password" to "nova frase bem comprida",
                ),
            ).status,
        ).isEqualTo(204)
        assertThat(
            laptop.post(
                "/api/v1/auth/reset-password",
                mapOf(
                    "token" to token,
                    "password" to "outra frase bem comprida",
                ),
            ).status,
        ).isEqualTo(422)
        assertThat(phone.post("/api/v1/auth/refresh").status).isEqualTo(401)
        assertThat(laptop.login(email, "nova frase bem comprida").status).isEqualTo(204)
    }

    @Test
    fun `aluno só encerra sessão própria`() {
        val ana = newBrowser(mvc, json).apply { register("Ana", email(), password, mailbox) }
        val bia = newBrowser(mvc, json).apply { register("Bia", email(), password, mailbox) }
        val anaSession = json.readTree(ana.get("/api/v1/me/sessions").contentAsString)[0]["id"].asString()

        assertThat(bia.delete("/api/v1/me/sessions/$anaSession").status).isEqualTo(404)
        assertThat(ana.get("/api/v1/me").status).isEqualTo(200)
    }

    @Test
    fun `auditoria não se altera e não guarda e-mail`() {
        newBrowser(mvc, json).register("I", email(), password, mailbox)
        val details = db.fetch("select actor_id, target_id, detail from audit_event").flatMap { it.intoList() }
        assertThat(details.filterNotNull()).noneMatch { it.toString().contains("@") }
        val error = runCatching { db.execute("update audit_event set outcome = 'OK'") }.exceptionOrNull()
        assertThat(error).hasMessageContaining("Auditoria nao se altera")
    }

    @Test
    fun `aviso de privacidade traz controlador e contato`() {
        val notice = json.readTree(newBrowser(mvc, json).get("/api/v1/auth/privacy-notice").contentAsString)
        assertThat(notice["controller"].asString()).isEqualTo("Controlador de teste")
        assertThat(notice["sections"].size()).isGreaterThan(3)
    }
}
