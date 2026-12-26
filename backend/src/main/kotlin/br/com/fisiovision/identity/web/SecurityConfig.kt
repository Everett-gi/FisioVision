package br.com.fisiovision.identity.web

import br.com.fisiovision.identity.IdentityProperties
import br.com.fisiovision.identity.account.ExternalIdentity
import br.com.fisiovision.identity.account.ExternalLogins
import br.com.fisiovision.identity.account.ExternalResult
import br.com.fisiovision.identity.session.Sessions
import jakarta.servlet.FilterChain
import jakarta.servlet.http.HttpServletRequest
import jakarta.servlet.http.HttpServletResponse
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.ObjectProvider
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.core.annotation.Order
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.config.Customizer
import org.springframework.security.config.ObjectPostProcessor
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.invoke
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.config.oauth2.client.CommonOAuth2Provider
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.security.oauth2.client.authentication.OAuth2AuthenticationToken
import org.springframework.security.oauth2.client.registration.ClientRegistrationRepository
import org.springframework.security.oauth2.client.registration.InMemoryClientRegistrationRepository
import org.springframework.security.oauth2.client.web.OAuth2AuthorizationRequestRedirectFilter
import org.springframework.security.oauth2.core.oidc.user.OidcUser
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter
import org.springframework.security.oauth2.server.resource.web.BearerTokenResolver
import org.springframework.security.oauth2.server.resource.web.authentication.BearerTokenAuthenticationFilter
import org.springframework.security.web.AuthenticationEntryPoint
import org.springframework.security.web.SecurityFilterChain
import org.springframework.security.web.access.AccessDeniedHandler
import org.springframework.security.web.authentication.session.NullAuthenticatedSessionStrategy
import org.springframework.security.web.csrf.CookieCsrfTokenRepository
import org.springframework.security.web.csrf.CsrfException
import org.springframework.security.web.csrf.CsrfFilter
import org.springframework.web.filter.OncePerRequestFilter
import java.time.Clock

/**
 * Tudo negado por padrão. Público: catálogo, saúde e os passos de entrada. O resto de `/api/v1` exige login,
 * e cada ação administrativa ainda exige a permissão no próprio método (`@PreAuthorize`).
 */
@Configuration(proxyBeanMethods = false)
@EnableMethodSecurity
class SecurityConfig {
    @Bean
    @Order(1)
    fun externalLoginChain(
        http: HttpSecurity,
        registrations: ObjectProvider<ClientRegistrationRepository>,
        logins: ExternalLogins,
        sessions: Sessions,
    ): SecurityFilterChain {
        http {
            securityMatcher("/api/v1/auth/oauth2/**")
            authorizeHttpRequests { authorize(anyRequest, permitAll) }
            // Só aqui existe sessão HTTP: guarda state, nonce e PKCE entre a ida ao Google e a volta.
            sessionManagement { sessionCreationPolicy = SessionCreationPolicy.IF_REQUIRED }
            registrations.ifAvailable?.let { repository ->
                oauth2Login {
                    clientRegistrationRepository = repository
                    authorizationEndpoint { baseUri = "/api/v1/auth/oauth2/authorization" }
                    redirectionEndpoint { baseUri = "/api/v1/auth/oauth2/callback/*" }
                    authenticationSuccessHandler = ExternalLoginFinish(logins, sessions)
                    authenticationFailureHandler = { request, response, _ ->
                        request.getSession(false)?.invalidate()
                        response.sendRedirect("/entrar?erro=PROVEDOR_FALHOU")
                    }
                }
            }
            addFilterBefore<OAuth2AuthorizationRequestRedirectFilter>(RememberNoticeVersion())
        }
        return http.build()
    }

    @Bean
    @Order(2)
    fun apiChain(http: HttpSecurity, identity: IdentityProperties, clock: Clock): SecurityFilterChain {
        // A SPA lê o cookie e devolve no cabeçalho X-XSRF-TOKEN em todo pedido que muda dado.
        http.csrf(
            Customizer {
                it.spa().csrfTokenRepository(csrfCookie()).withObjectPostProcessor(CsrfAlways)
                // Sem sessão no servidor, todo pedido parece uma entrada nova, e o padrão trocaria o código a cada um: dois
                // pedidos juntos, e o segundo chegaria com o código já vencido. O cookie `__Host-` não aceita valor de fora.
                it.sessionAuthenticationStrategy(NullAuthenticatedSessionStrategy())
            },
        )
        http.addFilterAfter(RequestLimits(identity.requests, clock), BearerTokenAuthenticationFilter::class.java)
        http {
            authorizeHttpRequests {
                PUBLIC_READS.forEach { authorize(HttpMethod.GET, it, permitAll) }
                authorize(HttpMethod.POST, "/api/v1/auth/*", permitAll)
                authorize("/actuator/health/**", permitAll)
                authorize("/v3/api-docs", permitAll) // desligado fora do perfil dev
                // Barreira na porta, antes de ler o corpo do pedido. O método ainda confere a permissão exata.
                authorize(
                    "/api/v1/admin/**",
                    hasAnyAuthority("usuario:gerenciar", "auditoria:ler", "conteudo:publicar"),
                )
                authorize("/api/v1/**", authenticated)
                authorize(anyRequest, denyAll)
            }
            oauth2ResourceServer {
                bearerTokenResolver = CookieTokenResolver()
                authenticationEntryPoint =
                    problem(HttpStatus.UNAUTHORIZED, "NAO_AUTENTICADO", "Entre na sua conta para continuar.")
                jwt { jwtAuthenticationConverter = permissionsFromToken() }
            }
            sessionManagement { sessionCreationPolicy = SessionCreationPolicy.STATELESS }
            formLogin { disable() }
            httpBasic { disable() }
            logout { disable() }
            headers { contentSecurityPolicy { policyDirectives = "default-src 'none'; frame-ancestors 'none'" } }
            exceptionHandling {
                accessDeniedHandler = AccessDeniedHandler { request, response, error ->
                    // Quem tenta o que não pode fica no log, com a conta e o endereço da API. Nada do corpo.
                    log.warn(
                        "Acesso negado ({}): {} {}, conta {}",
                        error.javaClass.simpleName,
                        request.method,
                        request.requestURI,
                        request.userPrincipal?.name ?: "sem login",
                    )
                    val write = if (error is CsrfException) {
                        problem(
                            HttpStatus.FORBIDDEN,
                            "CSRF",
                            "A página ficou desatualizada. Recarregue e tente de novo.",
                        )
                    } else {
                        problem(HttpStatus.FORBIDDEN, "SEM_PERMISSAO", "Sua conta não tem permissão para isto.")
                    }
                    write.commence(
                        request,
                        response,
                        org.springframework.security.authentication.InsufficientAuthenticationException(
                            error.message.orEmpty(),
                        ),
                    )
                }
            }
        }
        return http.build()
    }

    /** `__Host-`: o navegador só aceita este cookie por HTTPS e deste endereço exato, nunca de um subdomínio. */
    private fun csrfCookie() = CookieCsrfTokenRepository.withHttpOnlyFalse().apply {
        setCookieName(CSRF_COOKIE)
        setCookieCustomizer { it.secure(true).sameSite("Strict").path("/") }
    }

    // Sem este bean o Spring Boot cria um usuário padrão e imprime a senha no log.
    @Bean
    fun noFormLogin() = UserDetailsService { throw UsernameNotFoundException("Login é pela API própria") }

    private fun permissionsFromToken() = JwtAuthenticationConverter().apply {
        setJwtGrantedAuthoritiesConverter(
            JwtGrantedAuthoritiesConverter().apply {
                setAuthoritiesClaimName("perm")
                setAuthorityPrefix("")
            },
        )
    }

    private fun problem(status: HttpStatus, code: String, message: String) = AuthenticationEntryPoint {
            _,
            response,
            _,
        ->
        response.status = status.value()
        response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
        response.characterEncoding = Charsets.UTF_8.name()
        response.writer.write("""{"status":${status.value()},"code":"$code","detail":"$message"}""")
    }

    private companion object {
        private val log = LoggerFactory.getLogger(SecurityConfig::class.java)

        val PUBLIC_READS = listOf(
            "/api/v1/regions",
            "/api/v1/sources",
            "/api/v1/sources/*",
            "/api/v1/anatomy/**",
            "/api/v1/auth/options",
            "/api/v1/auth/privacy-notice",
            "/api/v1/content/**",
            "/api/v1/diagrams",
            "/api/v1/diagrams/*",
        )
    }
}

/** O token de acesso vem do cookie. Nos passos de entrada ele é ignorado: um vencido não pode impedir o login. */
class CookieTokenResolver : BearerTokenResolver {
    override fun resolve(request: HttpServletRequest): String? =
        if (request.requestURI.startsWith("/api/v1/auth/")) null else AuthCookies.read(request, AuthCookies.ACCESS)
}

/**
 * Com `oauth2ResourceServer`, o Spring dispensa do CSRF todo pedido que traz token de acesso, porque espera o token num
 * cabeçalho, que outro site não consegue mandar. O nosso vem em cookie, que o navegador manda sozinho: a dispensa
 * tiraria a proteção justo de quem está logado. Aqui ela volta a valer para todo pedido que muda dado.
 */
private object CsrfAlways : ObjectPostProcessor<CsrfFilter> {
    override fun <O : CsrfFilter> postProcess(filter: O): O =
        filter.apply { setRequireCsrfProtectionMatcher(CsrfFilter.DEFAULT_CSRF_MATCHER) }
}

const val CSRF_COOKIE = "__Host-XSRF-TOKEN"
private const val NOTICE_ATTRIBUTE = "fisiovision.notice"
const val LINK_ATTRIBUTE = "fisiovision.link"

/** Quem clica em "Entrar com Google" já viu o aviso; a versão vai junto e fica guardada até a volta. */
private class RememberNoticeVersion : OncePerRequestFilter() {
    override fun doFilterInternal(request: HttpServletRequest, response: HttpServletResponse, chain: FilterChain) {
        request.getParameter("aviso")?.let { request.getSession(true).setAttribute(NOTICE_ATTRIBUTE, it.take(40)) }
        chain.doFilter(request, response)
    }
}

private class ExternalLoginFinish(private val logins: ExternalLogins, private val sessions: Sessions) :
    org.springframework.security.web.authentication.AuthenticationSuccessHandler {
    override fun onAuthenticationSuccess(
        request: HttpServletRequest,
        response: HttpServletResponse,
        authentication: org.springframework.security.core.Authentication,
    ) {
        val user = authentication.principal as OidcUser
        val provider = (authentication as OAuth2AuthenticationToken).authorizedClientRegistrationId
        val session = request.getSession(false)
        val linkTo = session?.getAttribute(LINK_ATTRIBUTE) as String?
        val noticeVersion = session?.getAttribute(NOTICE_ATTRIBUTE) as String?
        // A sessão HTTP só servia para a ida e volta. Daqui em diante são os cookies próprios.
        session?.invalidate()
        val identity = ExternalIdentity(provider, user.subject!!, user.email, user.emailVerified == true, user.fullName)
        when (val result = logins.complete(identity, linkTo, noticeVersion, deviceOf(request))) {
            is ExternalResult.SignedIn -> {
                AuthCookies.read(request, AuthCookies.REFRESH)?.let(sessions::close)
                AuthCookies.write(response, result.tokens)
                response.sendRedirect("/")
            }

            ExternalResult.Linked -> response.sendRedirect("/conta?vinculado=$provider")

            is ExternalResult.Refused -> response.sendRedirect(
                if (linkTo !=
                    null
                ) {
                    "/conta?erro=${result.code}"
                } else {
                    "/entrar?erro=${result.code}"
                },
            )
        }
    }
}

/** Só existe com credencial do Google configurada; sem ela o botão some e a rota não abre. */
@Configuration(proxyBeanMethods = false)
@ConditionalOnExpression(
    "'\${fisiovision.identity.google.client-id:}' != '' && '\${fisiovision.identity.google.client-secret:}' != ''",
)
class GoogleLoginConfig {
    @Bean
    fun googleRegistration(properties: IdentityProperties): ClientRegistrationRepository =
        InMemoryClientRegistrationRepository(
            CommonOAuth2Provider.GOOGLE.getBuilder("google")
                .clientId(properties.google.clientId).clientSecret(properties.google.clientSecret)
                .redirectUri("{baseUrl}/api/v1/auth/oauth2/callback/{registrationId}")
                .build(),
        )
}
