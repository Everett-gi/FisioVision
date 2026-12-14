package br.com.fisiovision.platform.web

import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.http.HttpMethod
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.config.annotation.web.builders.HttpSecurity
import org.springframework.security.config.annotation.web.invoke
import org.springframework.security.config.http.SessionCreationPolicy
import org.springframework.security.core.userdetails.UserDetailsService
import org.springframework.security.core.userdetails.UsernameNotFoundException
import org.springframework.security.web.SecurityFilterChain

/**
 * Fase 1: não há login, então só leitura de catálogo é pública. O resto é negado por padrão;
 * endpoint novo nasce fechado até alguém abrir aqui de propósito.
 */
@Configuration(proxyBeanMethods = false)
class SecurityConfig {
    @Bean
    fun securityFilterChain(http: HttpSecurity): SecurityFilterChain {
        http {
            authorizeHttpRequests {
                PUBLIC_READS.forEach { authorize(HttpMethod.GET, it, permitAll) }
                authorize("/actuator/health/**", permitAll)
                authorize("/v3/api-docs", permitAll) // desligado fora do perfil dev
                authorize(anyRequest, denyAll)
            }
            sessionManagement { sessionCreationPolicy = SessionCreationPolicy.STATELESS }
            formLogin { disable() }
            httpBasic { disable() }
            logout { disable() }
            headers { contentSecurityPolicy { policyDirectives = "default-src 'none'; frame-ancestors 'none'" } }
            exceptionHandling {
                authenticationEntryPoint = org.springframework.security.web.AuthenticationEntryPoint { _, response, _ ->
                    response.status = HttpStatus.UNAUTHORIZED.value()
                    response.contentType = MediaType.APPLICATION_PROBLEM_JSON_VALUE
                    response.characterEncoding = Charsets.UTF_8.name()
                    response.writer.write("""{"status":401,"title":"Acesso negado","code":"NAO_AUTENTICADO"}""")
                }
            }
        }
        return http.build()
    }

    // Sem este bean o Spring Boot cria um usuário padrão e imprime a senha no log.
    @Bean
    fun noLocalUsersYet() = UserDetailsService { throw UsernameNotFoundException("Login chega na fase 2") }

    private companion object {
        val PUBLIC_READS = listOf("/api/v1/regions", "/api/v1/sources", "/api/v1/sources/*", "/api/v1/anatomy/**")
    }
}
