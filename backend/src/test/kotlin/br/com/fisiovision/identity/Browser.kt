package br.com.fisiovision.identity

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.identity.web.CSRF_COOKIE
import jakarta.servlet.http.Cookie
import org.springframework.http.MediaType
import org.springframework.mock.web.MockHttpServletResponse
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders
import tools.jackson.databind.json.JsonMapper

/** Um navegador mínimo: guarda cookies entre pedidos e devolve o token CSRF como a SPA faz. */
class Browser(private val mvc: MockMvc, private val json: JsonMapper) {
    val cookies = mutableMapOf<String, String>()

    fun get(path: String, vararg headers: Pair<String, String>) =
        send(MockMvcRequestBuilders.get(path).apply { headers.forEach { (name, value) -> header(name, value) } })

    fun post(path: String, body: Any? = null, csrf: Boolean = true) =
        send(MockMvcRequestBuilders.post(path), body, csrf)

    fun put(path: String, body: Any?, csrf: Boolean = true) = send(MockMvcRequestBuilders.put(path), body, csrf)

    fun delete(path: String) = send(MockMvcRequestBuilders.delete(path))

    fun upload(path: String, name: String, bytes: ByteArray) = send(
        MockMvcRequestBuilders.multipart(
            path,
        ).file(org.springframework.mock.web.MockMultipartFile("file", name, "application/pdf", bytes)),
    )

    fun register(name: String, email: String, password: String, mailbox: TestMailbox) {
        val version = json.readTree(get("/api/v1/auth/privacy-notice").contentAsString)["version"].asString()
        check(
            post(
                "/api/v1/auth/register",
                mapOf(
                    "name" to name,
                    "email" to email,
                    "password" to password,
                    "noticeVersion" to version,
                ),
            ).status ==
                202,
        )
        val confirm = post(
            "/api/v1/auth/confirm-email",
            mapOf(
                "token" to mailbox.last(email).token,
                "password" to password,
            ),
        )
        check(confirm.status == 204) { "confirmação falhou: ${confirm.contentAsString}" }
    }

    fun login(email: String, password: String) = post(
        "/api/v1/auth/login",
        mapOf(
            "email" to email,
            "password" to password,
        ),
    )

    fun me(): Map<*, *> = json.readValue(get("/api/v1/me").contentAsString, Map::class.java)

    private fun send(
        builder: AbstractMockHttpServletRequestBuilder<*>,
        body: Any? = null,
        csrf: Boolean = true,
    ): MockHttpServletResponse {
        if (cookies.isNotEmpty()) builder.cookie(*cookies.map { (k, v) -> Cookie(k, v) }.toTypedArray())
        if (csrf) cookies[CSRF_COOKIE]?.let { builder.header("X-XSRF-TOKEN", it) }
        builder.header("User-Agent", "Mozilla/5.0 (Linux; Android 15) Chrome/140.0 Mobile")
        body?.let { builder.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(it)) }
        val response = mvc.perform(builder).andReturn().response
        response.cookies.forEach { if (it.maxAge == 0) cookies.remove(it.name) else cookies[it.name] = it.value }
        return response
    }
}

typealias TestMailbox = br.com.fisiovision.TestMailbox

fun IntegrationTest.newBrowser(mvc: MockMvc, json: JsonMapper) = Browser(mvc, json).also {
    it.get("/api/v1/auth/options")
}
