package br.com.fisiovision.identity.web

import br.com.fisiovision.identity.IdentityProperties
import br.com.fisiovision.platform.RateLimiter
import br.com.fisiovision.platform.TooManyRequestsException
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken
import org.springframework.web.filter.OncePerRequestFilter
import java.time.Clock
import java.time.Duration

/**
 * Teto de pedidos por minuto: por conta, ou por endereço para quem não entrou. Muito acima do que uma pessoa
 * estudando faz; serve para um programa não copiar o acervo inteiro nem encher o banco de lixo.
 */
class RequestLimits(limits: IdentityProperties.Requests, clock: Clock) : OncePerRequestFilter() {
    private val log = LoggerFactory.getLogger(javaClass)
    private val byAccount = RateLimiter(limits.accountPerMinute, Duration.ofMinutes(1), clock)
    private val byAddress = RateLimiter(limits.visitorPerMinute, Duration.ofMinutes(1), clock)

    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        val account = (SecurityContextHolder.getContext().authentication as? JwtAuthenticationToken)?.name
        try {
            if (account != null) byAccount.hit(account) else byAddress.hit(request.remoteAddr)
        } catch (_: TooManyRequestsException) {
            log.warn("Pedidos demais: {} {}, conta {}", request.method, request.requestURI, account ?: "sem login")
            response.status = HttpStatus.TOO_MANY_REQUESTS.value()
            response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
            response.characterEncoding = Charsets.UTF_8.name()
            response.writer.write(
                """{"status":429,"code":"PEDIDOS_DEMAIS","detail":"Pedidos demais em pouco tempo. Espere um minuto."}""",
            )
            return
        }
        chain.doFilter(request, response)
    }
}
