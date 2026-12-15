package br.com.fisiovision.identity

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.account.ExternalIdentity
import br.com.fisiovision.identity.account.ExternalLogins
import br.com.fisiovision.identity.account.ExternalResult
import br.com.fisiovision.platform.PersonalData
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.test.web.servlet.MockMvc
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

class AdminAndPrivacyTest(
    private val mvc: MockMvc,
    private val json: JsonMapper,
    private val db: DSLContext,
    private val personalData: List<PersonalData>,
    private val external: ExternalLogins,
) : IntegrationTest() {
    private val password = "frase comprida de teste"

    private fun email() = "p-${UUID.randomUUID()}@exemplo.test"

    /** A primeira administradora nasce da configuração; as demais, pelas mãos dela. */
    private fun admin(): Browser {
        val browser = newBrowser(mvc, json)
        if (browser.login("primeira-admin@exemplo.test", password).status != 204) {
            browser.register("Admin", "primeira-admin@exemplo.test", password, mailbox)
        }
        return browser
    }

    @Test
    fun `papel novo vale na hora, sem esperar o token vencer`() {
        val admin = admin()
        assertThat(admin.me()["roles"] as List<*>).contains("ADMIN")
        val email = email()
        val promoted = newBrowser(mvc, json).apply { register("Nova admin", email, password, mailbox) }
        val id = promoted.me()["id"]

        assertThat(
            admin.put("/api/v1/admin/users/$id/roles", mapOf("roles" to listOf("ALUNO", "ADMIN"))).status,
        ).isEqualTo(204)
        assertThat(promoted.get("/api/v1/me").status).isEqualTo(401)
        assertThat(promoted.post("/api/v1/auth/refresh").status).isEqualTo(204)
        assertThat(promoted.me()["permissions"] as List<*>).contains("conteudo:publicar")
        admin.put("/api/v1/admin/users/$id/roles", mapOf("roles" to listOf("ALUNO")))

        val audit = json.readValue(
            admin.get("/api/v1/admin/audit").contentAsString,
            Map::class.java,
        )["events"] as List<*>
        assertThat(audit.map { (it as Map<*, *>)["action"] }).contains("PAPEIS_ALTERADOS", "AUDITORIA_CONSULTADA")
    }

    @Test
    fun `bloquear derruba a sessão e não sobra sistema sem administrador`() {
        val admin = admin()
        val student = newBrowser(mvc, json).apply { register("Aluno", email(), password, mailbox) }
        val id = student.me()["id"]
        assertThat(admin.put("/api/v1/admin/users/$id/status", mapOf("status" to "BLOQUEADA")).status).isEqualTo(204)
        assertThat(student.post("/api/v1/auth/refresh").status).isEqualTo(401)

        val adminId = admin.me()["id"]
        val removeSelf = admin.put("/api/v1/admin/users/$adminId/roles", mapOf("roles" to listOf("ALUNO")))
        assertThat(json.readTree(removeSelf.contentAsString)["code"].asString()).isEqualTo("ULTIMO_ADMIN")
        val deleteSelf = admin.post("/api/v1/me/delete", mapOf("password" to password))
        assertThat(json.readTree(deleteSelf.contentAsString)["code"].asString()).isEqualTo("ULTIMO_ADMIN")
    }

    @Test
    fun `toda tabela com dado de pessoa entra na exportação e sai na exclusão`() {
        val linked = db.fetch(
            """
            select m.name as tabela, f."on_delete" as regra
            from sqlite_master m join pragma_foreign_key_list(m.name) f
            where m.type = 'table' and f."table" = 'user_account'
            """.trimIndent(),
        )
        val declared = personalData.flatMap { it.tables }.toSet()
        assertThat(linked.map { it["tabela"] as String } + "user_account").allMatch { it in declared }
        assertThat(linked.map { it["regra"] }).allMatch { it == "CASCADE" }
    }

    @Test
    fun `exportar traz os dados e excluir apaga a conta`() {
        val email = email()
        val browser = newBrowser(mvc, json).apply { register("Carla", email, password, mailbox) }
        val id = browser.me()["id"] as String

        val export = browser.post("/api/v1/me/export", mapOf("password" to password))
        assertThat(export.getHeader("Content-Disposition")).contains("attachment")
        val data = json.readTree(export.contentAsString)
        assertThat(data["conta"]["email"].asString()).isEqualTo(email)
        assertThat(data["aparelhos"][0]["device"].asString()).isEqualTo("Chrome no Android")
        assertThat(export.contentAsString).doesNotContain("argon2")

        assertThat(browser.post("/api/v1/me/delete", mapOf("password" to "errada errada")).status).isEqualTo(422)
        assertThat(browser.post("/api/v1/me/delete", mapOf("password" to password)).status).isEqualTo(204)
        assertThat(db.fetchCount(db.selectFrom("user_account").where("id = ?", id))).isZero()
        assertThat(db.fetchCount(db.selectFrom("user_session").where("user_id = ?", id))).isZero()
        assertThat(newBrowser(mvc, json).login(email, password).status).isEqualTo(401)
    }

    @Test
    fun `entrada externa nunca junta contas só pelo e-mail`() {
        val email = email()
        newBrowser(mvc, json).register("Dani", email, password, mailbox)
        val version = json.readTree(
            newBrowser(mvc, json).get("/api/v1/auth/privacy-notice").contentAsString,
        )["version"].asString()
        val google =
            ExternalIdentity("google", "sub-${UUID.randomUUID()}", email, emailVerified = true, name = "Dani G")

        assertThat(
            external.complete(google, null, version, "Chrome no Android"),
        ).isEqualTo(ExternalResult.Refused("EMAIL_JA_CADASTRADO"))
        val fresh = google.copy(subject = "sub-${UUID.randomUUID()}", email = email())
        assertThat(external.complete(fresh, null, null, "x")).isEqualTo(ExternalResult.Refused("AVISO_NAO_LIDO"))
        assertThat(
            external.complete(fresh.copy(emailVerified = false), null, version, "x"),
        ).isEqualTo(ExternalResult.Refused("EMAIL_NAO_VERIFICADO"))
        assertThat(external.complete(fresh, null, version, "x")).isInstanceOf(ExternalResult.SignedIn::class.java)
        // Segunda vez: mesma identidade, mesma conta.
        assertThat(external.complete(fresh, null, version, "x")).isInstanceOf(ExternalResult.SignedIn::class.java)
    }
}
