package br.com.fisiovision.identity

import br.com.fisiovision.IntegrationTest
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.SoftAssertions.assertSoftly
import org.junit.jupiter.api.Test
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.test.web.servlet.MockMvc
import org.springframework.web.bind.annotation.RequestMethod
import org.springframework.web.servlet.mvc.method.annotation.RequestMappingHandlerMapping
import tools.jackson.databind.json.JsonMapper
import java.util.UUID

/**
 * Varre todos os endpoints da aplicação, inclusive os que ainda vão existir: endpoint novo que esquecer
 * de exigir login ou permissão quebra este teste sem ninguém precisar lembrar de escrever outro.
 */
class AuthorizationTest(
    private val mvc: MockMvc,
    private val json: JsonMapper,
    @Qualifier("requestMappingHandlerMapping") private val mappings: RequestMappingHandlerMapping,
) : IntegrationTest() {
    private val public = setOf(
        "GET /api/v1/regions",
        "GET /api/v1/sources",
        "GET /api/v1/sources/{id}",
        "GET /api/v1/anatomy/catalog",
        "GET /api/v1/anatomy/models/{id}/{version}.glb",
        "GET /api/v1/auth/options",
        "GET /api/v1/auth/privacy-notice",
        "GET /api/v1/content/fichas",
        "GET /api/v1/content/fichas/{conceptId}",
        "GET /api/v1/diagrams",
        "GET /api/v1/diagrams/{id}",
    )

    private val endpoints = mappings.handlerMethods.keys.flatMap { info ->
        val methods = info.methodsCondition.methods.ifEmpty { setOf(RequestMethod.GET) }
        info.patternValues.filter { it.startsWith("/api/") }.flatMap { path -> methods.map { "$it $path" } }
    }

    @Test
    fun `sem login, só o catálogo e a entrada respondem`() {
        val browser = newBrowser(mvc, json)
        assertSoftly { soft ->
            endpoints.filterNot { it in public || it.startsWith("POST /api/v1/auth/") }.forEach { endpoint ->
                soft.assertThat(call(browser, endpoint)).`as`(endpoint).isEqualTo(401)
            }
        }
    }

    @Test
    fun `aluno não usa nenhum endpoint de administração`() {
        val student = newBrowser(mvc, json).apply {
            register("Aluno", "a-${UUID.randomUUID()}@exemplo.test", "frase comprida de aluno", mailbox)
        }
        val admin = endpoints.filter { it.contains("/admin/") }
        assertThat(admin).hasSizeGreaterThanOrEqualTo(15)
        assertSoftly { soft -> admin.forEach { soft.assertThat(call(student, it)).`as`(it).isEqualTo(403) } }
    }

    private fun call(browser: Browser, endpoint: String): Int {
        val (method, pattern) = endpoint.split(" ")
        val path = pattern.replace(Regex("\\{[^}]+}"), "x")
        return when (method) {
            "GET" -> browser.get(path)
            "POST" -> browser.post(path, emptyMap<String, Any>())
            "PUT" -> browser.put(path, emptyMap<String, Any>())
            "DELETE" -> browser.delete(path)
            else -> error("método sem teste: $method")
        }.status
    }
}
