package br.com.fisiovision.identity.account

import br.com.fisiovision.identity.IdentityProperties
import br.com.fisiovision.platform.web.RuleException
import org.springframework.security.crypto.argon2.Argon2PasswordEncoder
import org.springframework.stereotype.Component
import java.security.MessageDigest
import java.util.HexFormat
import java.util.concurrent.Semaphore

/** Argon2id. Nunca chame dentro de transação: o hash é lento de propósito e há uma só conexão de escrita. */
@Component
class Passwords(properties: IdentityProperties) {
    private val encoder =
        Argon2PasswordEncoder(16, 32, 1, properties.argon2.memoryKib, properties.argon2.iterations)

    // Cada hash ocupa memória; sem teto, muitos logins juntos derrubariam o servidor.
    private val slots = Semaphore(Runtime.getRuntime().availableProcessors().coerceAtLeast(2))
    private val decoy = encoder.encode("senha que ninguém usa")

    /** As mais usadas em vazamentos, só o resumo. Origem em tools/senhas/gerar_vazadas.py. */
    private val leaked: Set<String> = javaClass.getResourceAsStream("/senhas-vazadas.txt")!!.bufferedReader()
        .useLines { lines -> lines.filterNot { it.startsWith("#") }.toHashSet() }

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

            isLeaked(lowered) || isObvious(lowered) || lowered.contains(email.substringBefore('@').lowercase()) ->
                "Esta senha é fácil de adivinhar. Escolha outra."

            else -> return
        }
        throw RuleException("SENHA_FRACA", problem)
    }

    private fun isLeaked(lowered: String): Boolean {
        val digest = MessageDigest.getInstance("SHA-256").digest(lowered.toByteArray())
        return HexFormat.of().formatHex(digest, 0, LEAKED_BYTES) in leaked
    }

    /** "fisioterapia2026", "senhasenha", "Flamengo!!10": tirando número e símbolo, sobra só palavra óbvia. */
    private fun isObvious(lowered: String): Boolean {
        val letters = lowered.filter(Char::isLetter)
        return OBVIOUS.any { letters.isNotEmpty() && letters.replace(it, "").isEmpty() }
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
        const val LEAKED_BYTES = 8

        /** Nome do app, do curso e as palavras que a lista internacional de vazamentos não cobre. */
        val OBVIOUS = listOf(
            "fisioterapia", "fisiovision", "fisio", "anatomia", "estudante", "faculdade", "universidade", "senha",
            "minhasenha", "mudar", "trocar", "administrador", "admin", "aluno", "professor", "brasil", "flamengo",
            "corinthians", "palmeiras", "saopaulo", "santos", "gremio", "internacional", "cruzeiro", "atletico",
            "vasco", "botafogo", "fluminense", "bahia", "euteamo", "teamo", "deusefiel", "jesuscristo", "jesus",
        )
    }
}
