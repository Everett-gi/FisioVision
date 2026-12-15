package br.com.fisiovision.platform

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import java.util.HexFormat

/** Segredo aleatório de 256 bits. Quem recebe guarda o texto; o banco guarda só o hash. */
object Tokens {
    private val random = SecureRandom()

    fun create(): String = Base64.getUrlEncoder().withoutPadding().encodeToString(ByteArray(32).also(random::nextBytes))

    // SHA-256 simples basta: o segredo já tem 256 bits, não há dicionário para testar contra ele.
    fun hash(token: String): String =
        HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(token.toByteArray()))
}
