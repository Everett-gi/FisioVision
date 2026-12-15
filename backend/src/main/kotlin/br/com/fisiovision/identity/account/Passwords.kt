package br.com.fisiovision.identity.account

import br.com.fisiovision.identity.IdentityProperties
import br.com.fisiovision.platform.web.RuleException
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import org.springframework.stereotype.Component
import java.util.concurrent.Semaphore

/** Argon2id. Nunca chame dentro de transação: o hash é lento de propósito e há uma só conexão de escrita. */
@Component
class Passwords(properties: IdentityProperties) {
    private val encoder =
        Argon2PasswordEncoder(16, 32, 1, properties.argon2.memoryKib, properties.argon2.iterations)

    // Cada hash ocupa memória; sem teto, muitos logins juntos derrubariam o servidor.
    private val slots = Semaphore(Runtime.getRuntime().availableProcessors().coerceAtLeast(2))
    private val decoy = encoder.encode("senha que ninguém usa")

    fun hash(password: String): String = limited { encoder.encode(password)!! }

    /** Sem conta, compara com um hash falso: a resposta leva o mesmo tempo e não revela quem tem cadastro. */
    fun matches(password: String, hash: String?): Boolean =
        limited { encoder.matches(password, hash ?: decoy) } && hash != null

    fun outdated(hash: String): Boolean = encoder.upgradeEncoding(hash)

    /** Comprimento vale mais que símbolo obrigatório (NIST SP 800-63B). */
    fun requireStrong(password: String, email: String) {
        val lowered = password.lowercase()
        val problem = when {
            password.length < MIN_LENGTH -> "Use pelo menos $MIN_LENGTH caracteres."

            password.length > MAX_LENGTH -> "Use no máximo $MAX_LENGTH caracteres."

            lowered.toSet().size < 5 -> "Esta senha repete poucos caracteres. Escolha outra."

            lowered in COMMON || lowered.contains(email.substringBefore('@').lowercase()) ->
                "Esta senha é fácil de adivinhar. Escolha outra."

            else -> return
        }
        throw RuleException("SENHA_FRACA", problem)
    }

    private fun <T> limited(work: () -> T): T {
        slots.acquire()
        try {
            return work()
        } finally {
            slots.release()
        }
    }

    private companion object {
        const val MIN_LENGTH = 10
        const val MAX_LENGTH = 128
        val COMMON = setOf(
            "1234567890", "0123456789", "0987654321", "12345678910", "123456789a", "qwertyuiop", "1q2w3e4r5t",
            "password123", "password1234", "senha12345", "senha123456", "minhasenha", "minhasenha123", "brasil2026",
            "fisioterapia", "fisioterapia123", "fisiovision", "fisiovision123", "flamengo123", "corinthians",
            "palmeiras123", "euteamo123", "abcdefghij", "iloveyou123", "administrador",
        )
    }
}
