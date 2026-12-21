package br.com.fisiovision.identity

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.account.Accounts
import br.com.fisiovision.identity.account.Passwords
import br.com.fisiovision.identity.web.AuthCookies
import br.com.fisiovision.identity.web.CSRF_COOKIE
import br.com.fisiovision.identity.web.RequestLimits
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.boot.test.system.CapturedOutput
import org.springframework.boot.test.system.OutputCaptureExtension
import org.springframework.mock.web.MockFilterChain
import org.springframework.mock.web.MockHttpServletRequest
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.util.UUID

/** Falhas achadas na auditoria da fase 9. Cada teste reproduz o ataque. */
@ExtendWith(OutputCaptureExtension::class)
class AuthHardeningTest(
    private val mvc: MockMvc,
    private val json: JsonMapper,
    private val db: DSLContext,
    private val accounts: Accounts,
    private val passwords: Passwords,
    private val guard: TestAccountsGuard,
) : IntegrationTest() {
    private val password = "uma frase longa de teste"

    private fun email() = "aluno-${UUID.randomUUID()}@exemplo.test"

    @Test
    fun `conta bloqueada antes de confirmar o e-mail não entra pelo link de confirmação`() {
        val browser = newBrowser(mvc, json)
        val address = email()
        val version = json.readTree(browser.get("/api/v1/auth/privacy-notice").contentAsString)["version"].asString()
        val form = mapOf("name" to "Z", "email" to address, "password" to password, "noticeVersion" to version)
        assertThat(browser.post("/api/v1/auth/register", form).status).isEqualTo(202)
        db.execute("update user_account set status = 'BLOQUEADA' where email = ?", address)

        val confirm = mapOf("token" to mailbox.last(address).token, "password" to password)
        assertThat(browser.post("/api/v1/auth/confirm-email", confirm).status).isEqualTo(403)
        assertThat(browser.cookies).doesNotContainKey(AuthCookies.ACCESS)
    }

    @Test
    fun `senha comum é recusada mesmo com dez caracteres ou mais`() {
        val browser = newBrowser(mvc, json)
        val version = json.readTree(browser.get("/api/v1/auth/privacy-notice").contentAsString)["version"].asString()
        for (weak in listOf("basketball1", "Liverpool123", "qwerty123456", "senhasenha", "fisioterapia2026")) {
            val form = mapOf("name" to "Y", "email" to email(), "password" to weak, "noticeVersion" to version)
            assertThat(browser.post("/api/v1/auth/register", form).status).`as`(weak).isEqualTo(422)
        }
    }

    @Test
    fun `conta de teste que veio no banco de desenvolvimento não entra em produção`() {
        val public = "estudar-anatomia-2026"
        val admin = accounts.create("admin@exemplo.test", "Admin", passwords.hash(public), true, "x")!!
        accounts.setRoles(admin.id, setOf("ADMIN"))
        val intruder = newBrowser(mvc, json)
        assertThat(intruder.login("admin@exemplo.test", public).status).isEqualTo(204)
        assertThat(intruder.get("/api/v1/admin/users").status).isEqualTo(200)

        guard.lock()

        assertThat(intruder.get("/api/v1/admin/users").status).isEqualTo(401)
        assertThat(intruder.post("/api/v1/auth/refresh").status).isEqualTo(401)
        assertThat(newBrowser(mvc, json).login("admin@exemplo.test", public).status).isEqualTo(403)
        assertThat(accounts.activeAdmins()).doesNotContain(admin.id)
        db.execute("delete from user_account where id = ?", admin.id)
    }

    @Test
    fun `tentativa de entrar na administração e senha errada ficam registradas, sem o e-mail`(output: CapturedOutput) {
        val address = email()
        val student = newBrowser(mvc, json).apply { register("W", address, password, mailbox) }
        assertThat(student.get("/api/v1/admin/users").status).isEqualTo(403)
        assertThat(output.all).contains("Acesso negado", "GET /api/v1/admin/users").doesNotContain(address)

        val count = "select count(*) from audit_event where action = 'LOGIN' and detail = 'conta inexistente'"
        val before = (db.fetchValue(count) as Number).toInt()
        newBrowser(mvc, json).login(email(), "senha errada demais")
        assertThat((db.fetchValue(count) as Number).toInt()).isEqualTo(before + 1)
    }

    @Test
    fun `entrar de novo encerra a sessão que este navegador tinha`() {
        val address = email()
        val browser = newBrowser(mvc, json).apply { register("V", address, password, mailbox) }
        val old = browser.cookies[AuthCookies.REFRESH]!!
        assertThat(browser.login(address, password).status).isEqualTo(204)
        val copy = newBrowser(mvc, json).apply { cookies[AuthCookies.REFRESH] = old }
        assertThat(copy.post("/api/v1/auth/refresh").status).isEqualTo(401)
        assertThat(browser.post("/api/v1/auth/refresh").status).isEqualTo(204)
        assertThat(json.readTree(browser.get("/api/v1/me/sessions").contentAsString).size()).isEqualTo(1)
    }

    @Test
    fun `cookies só valem por HTTPS e para este endereço`() {
        val response = mvc.perform(MockMvcRequestBuilders.get("/api/v1/auth/options")).andReturn().response
        val csrf = response.getCookie(CSRF_COOKIE)!!
        assertThat(csrf.secure).isTrue()
        assertThat(csrf.path).isEqualTo("/")
        assertThat(csrf.domain).isNull()
        assertThat(csrf.getAttribute("SameSite")).isEqualTo("Strict")
    }

    @Test
    fun `passar do teto de pedidos por minuto devolve 429 e volta no minuto seguinte`() {
        val limits = RequestLimits(IdentityProperties.Requests(accountPerMinute = 5, visitorPerMinute = 3), clock)
        fun call(address: String): Int {
            val request = MockHttpServletRequest("GET", "/api/v1/regions").apply { remoteAddr = address }
            return MockHttpServletResponse().also { limits.doFilter(request, it, MockFilterChain()) }.status
        }
        assertThat((1..4).map { call("198.51.100.1") }).containsExactly(200, 200, 200, 429)
        assertThat(call("198.51.100.2")).isEqualTo(200)
        clock.advance(Duration.ofSeconds(61))
        assertThat(call("198.51.100.1")).isEqualTo(200)
    }
}
