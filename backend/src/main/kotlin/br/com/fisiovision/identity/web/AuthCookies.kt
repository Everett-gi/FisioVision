package br.com.fisiovision.identity.web

import br.com.fisiovision.identity.session.AccessTokens
import br.com.fisiovision.identity.session.Sessions
import br.com.fisiovision.identity.session.TokenPair
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.springframework.http.HttpHeaders
import org.springframework.http.ResponseCookie
import java.time.Duration

/** Os tokens vivem só em cookie HttpOnly: JavaScript da página não os alcança, nem com XSS. */
object AuthCookies {
    const val ACCESS = "__Host-fv_access"
    const val REFRESH = "__Secure-fv_refresh"

    // O refresh só viaja para os endpoints de autenticação, não em todo pedido.
    private const val REFRESH_PATH = "/api/v1/auth"

    fun write(response: HttpServletResponse, tokens: TokenPair) {
        add(response, ACCESS, tokens.access, "/", AccessTokens.VALIDITY)
        add(response, REFRESH, tokens.refresh, REFRESH_PATH, Sessions.IDLE)
    }

    fun clear(response: HttpServletResponse) {
        add(response, ACCESS, "", "/", Duration.ZERO)
        add(response, REFRESH, "", REFRESH_PATH, Duration.ZERO)
    }

    fun read(request: HttpServletRequest, name: String): String? =
        request.cookies?.firstOrNull { it.name == name }?.value?.takeIf(String::isNotBlank)

    private fun add(response: HttpServletResponse, name: String, value: String, path: String, age: Duration) {
        val cookie = ResponseCookie.from(name, value)
            .httpOnly(true).secure(true).sameSite("Strict").path(path).maxAge(age).build()
        response.addHeader(HttpHeaders.SET_COOKIE, cookie.toString())
    }
}

/** "Chrome no Android". Basta para a pessoa reconhecer o aparelho; o user-agent inteiro seria rastro demais. */
fun deviceOf(request: HttpServletRequest): String {
    val agent = request.getHeader(HttpHeaders.USER_AGENT).orEmpty()
    val browser = when {
        "Edg/" in agent -> "Edge"
        "OPR/" in agent -> "Opera"
        "Firefox/" in agent -> "Firefox"
        "Chrome/" in agent || "CriOS/" in agent -> "Chrome"
        "Safari/" in agent -> "Safari"
        else -> "Navegador"
    }
    val system = when {
        "Android" in agent -> "Android"
        "iPhone" in agent -> "iPhone"
        "iPad" in agent -> "iPad"
        "Windows" in agent -> "Windows"
        "Mac OS X" in agent -> "Mac"
        "Linux" in agent -> "Linux"
        else -> "sistema desconhecido"
    }
    return "$browser no $system"
}
