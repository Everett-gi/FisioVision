package br.com.fisiovision.identity.session

import com.github.benmanes.caffeine.cache.Caffeine
import com.nimbusds.jose.jwk.source.ImmutableSecret
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2Error
import org.springframework.security.oauth2.core.OAuth2TokenValidator
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult
import org.springframework.security.oauth2.jose.jws.MacAlgorithm
import org.springframework.security.oauth2.jwt.JwsHeader
import org.springframework.security.oauth2.jwt.Jwt
import org.springframework.security.oauth2.jwt.JwtClaimsSet
import org.springframework.security.oauth2.jwt.JwtDecoder
import org.springframework.security.oauth2.jwt.JwtEncoderParameters
import org.springframework.security.oauth2.jwt.JwtIssuerValidator
import org.springframework.security.oauth2.jwt.JwtTimestampValidator
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder
import org.springframework.security.oauth2.jwt.NimbusJwtEncoder
import org.springframework.stereotype.Component
import java.security.SecureRandom
import java.time.Clock
import java.time.Duration
import javax.crypto.spec.SecretKeySpec

/**
 * JWT de 10 minutos. A chave nasce na memória a cada início e nunca é gravada: não há segredo para
 * guardar nem vazar, e cada reinício já é uma troca de chave. O custo é um refresh silencioso por aparelho.
 */
@Component
class AccessTokens(private val clock: Clock) {
    internal val key = SecretKeySpec(ByteArray(32).also { SecureRandom().nextBytes(it) }, "HmacSHA256")
    private val encoder = NimbusJwtEncoder(ImmutableSecret(key))

    // Revogados há menos tempo que a validade do JWT. Depois disso o próprio prazo os derruba.
    private val revoked = Caffeine.newBuilder().expireAfterWrite(VALIDITY.plusMinutes(1)).build<String, Long>()

    fun issue(userId: String, sessionId: String, permissions: Set<String>): String {
        val now = clock.instant()
        // Nasce sempre depois da última revogação, mesmo no mesmo milissegundo; senão já nasceria revogado.
        val floor = listOf(userId, sessionId).mapNotNull(revoked::getIfPresent).maxOrNull()?.plus(1) ?: 0
        val issuedMs = maxOf(now.toEpochMilli(), floor)
        val claims = JwtClaimsSet.builder()
            .issuer(ISSUER).audience(listOf(AUDIENCE)).subject(userId)
            .issuedAt(now).expiresAt(now.plus(VALIDITY))
            .claim("sid", sessionId).claim("perm", permissions.toList()).claim("iatms", issuedMs)
            .build()
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).tokenValue
    }

    /** Derruba na hora o JWT de uma sessão ou de um usuário; o próximo refresh decide se ele volta. */
    fun revoke(id: String) = revoked.put(id, clock.millis())

    internal fun isRevoked(jwt: Jwt): Boolean {
        val issued = (jwt.claims["iatms"] as? Number)?.toLong() ?: return true
        return listOf(jwt.subject, jwt.getClaimAsString("sid")).any { id ->
            id?.let(revoked::getIfPresent)?.let { issued <= it }
                ?: false
        }
    }

    companion object {
        val VALIDITY: Duration = Duration.ofMinutes(10)
        const val ISSUER = "fisiovision"
        const val AUDIENCE = "fisiovision-web"
    }
}

@Configuration(proxyBeanMethods = false)
class AccessTokenConfig {
    @Bean
    fun jwtDecoder(tokens: AccessTokens, clock: Clock): JwtDecoder =
        NimbusJwtDecoder.withSecretKey(tokens.key).macAlgorithm(MacAlgorithm.HS256).build().apply {
            setJwtValidator(
                DelegatingOAuth2TokenValidator(
                    JwtTimestampValidator(Duration.ofSeconds(5)).apply { setClock(clock) },
                    JwtIssuerValidator(AccessTokens.ISSUER),
                    check("audiência errada") { AccessTokens.AUDIENCE in it.audience.orEmpty() },
                    check("sessão encerrada") { !tokens.isRevoked(it) },
                ),
            )
        }

    private fun check(problem: String, valid: (Jwt) -> Boolean) = OAuth2TokenValidator<Jwt> {
        if (valid(
                it,
            )
        ) {
            OAuth2TokenValidatorResult.success()
        } else {
            OAuth2TokenValidatorResult.failure(
                OAuth2Error("invalid_token", problem, null),
            )
        }
    }
}
