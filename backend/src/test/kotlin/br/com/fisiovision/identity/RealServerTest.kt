package br.com.fisiovision.identity

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.web.CSRF_COOKIE
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.web.server.LocalServerPort
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.util.UUID

/**
 * Num servidor de verdade: o MockMvc não passa pelo Tomcat, que é quem lê os cabeçalhos do proxy.
 * O Caddy reescreve `X-Forwarded-For`, mas repassa o `Forwarded` que o visitante mandar.
 */
@SpringBootTest(
    webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
    properties = [
        "fisiovision.backup.cron=-",
        "fisiovision.identity.public-url=https://fisiovision.test",
        "fisiovision.identity.argon2.memory-kib=1024",
        "fisiovision.identity.argon2.iterations=1",
        "fisiovision.identity.google.client-id=cliente-de-teste",
        "fisiovision.identity.google.client-secret=segredo-de-teste",
    ],
)
class RealServerTest(@LocalServerPort private val port: Int) : IntegrationTest() {
    private val http = HttpClient.newHttpClient()

    private fun login(csrf: String, vararg headers: String): Int {
        val body = """{"email":"${UUID.randomUUID()}@exemplo.test","password":"senha errada demais"}"""
        val request = HttpRequest.newBuilder(URI("http://localhost:$port/api/v1/auth/login"))
            .header("Content-Type", "application/json").header("Cookie", "$CSRF_COOKIE=$csrf")
            .header("X-XSRF-TOKEN", csrf).headers(*headers)
            .POST(HttpRequest.BodyPublishers.ofString(body)).build()
        return http.send(request, HttpResponse.BodyHandlers.ofString()).statusCode()
    }

    @Test
    fun `visitante não escolhe o próprio endereço com o cabeçalho Forwarded`() {
        val csrf = UUID.randomUUID().toString()
        // O que o Caddy manda: o endereço real em X-Forwarded-For, e o Forwarded do visitante intacto.
        repeat(100) {
            assertThat(login(csrf, "X-Forwarded-For", "198.51.100.7", "Forwarded", "for=203.0.113.$it")).isEqualTo(401)
        }
        assertThat(login(csrf, "X-Forwarded-For", "198.51.100.7", "Forwarded", "for=203.0.113.200")).isEqualTo(429)
        // Outro endereço de verdade continua entrando: o limite é por endereço, não geral.
        assertThat(login(csrf, "X-Forwarded-For", "198.51.100.8")).isEqualTo(401)
    }

    private fun raw(method: String, path: String): HttpResponse<String> = http.send(
        HttpRequest.newBuilder(URI("http://localhost:$port$path")).method(method, HttpRequest.BodyPublishers.noBody())
            .header("X-Forwarded-Proto", "https").header("X-Forwarded-Host", "fisiovision.test").build(),
        HttpResponse.BodyHandlers.ofString(),
    )

    @Test
    fun `a ida ao Google leva state, nonce e PKCE, e volta só para este site`() {
        val response = raw("GET", "/api/v1/auth/oauth2/authorization/google")
        assertThat(response.statusCode()).isIn(302, 303)
        val target = response.headers().firstValue("Location").get()
        assertThat(target).startsWith("https://accounts.google.com/")
            .contains("state=", "nonce=", "code_challenge=", "code_challenge_method=S256", "response_type=code")
            .contains("redirect_uri=https://fisiovision.test/api/v1/auth/oauth2/callback/google")
            .doesNotContain("segredo-de-teste")
        assertThat(response.headers().firstValue("Set-Cookie").get())
            .startsWith("__Secure-fv_oauth=").contains("HttpOnly", "Secure", "SameSite=Lax", "Path=/api/v1/auth")
    }

    @Test
    fun `TRACE e caminho desconhecido não mostram nada de dentro`() {
        assertThat(raw("TRACE", "/api/v1/regions").statusCode()).isIn(400, 401, 403, 405)
        for (path in listOf("/", "/v3/api-docs", "/actuator/env", "/api/v1/anatomy/models/..%2f..%2fdb/x.glb")) {
            val response = raw("GET", path)
            assertThat(response.statusCode()).`as`(path).isBetween(400, 499)
            assertThat(response.body()).`as`(path).doesNotContain("Exception", "at br.com", "org.springframework")
        }
    }
}
