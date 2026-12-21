package br.com.fisiovision

import br.com.fisiovision.identity.account.Mailer
import org.jooq.DSLContext
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.test.context.TestConfiguration
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Import
import org.springframework.context.annotation.Primary
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.TestConstructor
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.concurrent.CopyOnWriteArrayList

/** Sobe a aplicação inteira sobre um SQLite real e cifrado. Nada de H2. */
@SpringBootTest(
    properties = [
        "springdoc.api-docs.enabled=true",
        "fisiovision.backup.cron=-",
        // O conteúdo que vem com o app ocuparia as estruturas que os testes usam. ShippedDraftsTest o confere.
        "fisiovision.content-drafts=false",
        "fisiovision.privacy.controller=Controlador de teste",
        "fisiovision.privacy.contact=privacidade@exemplo.test",
        "fisiovision.identity.public-url=https://fisiovision.test",
        "fisiovision.identity.first-admin-email=primeira-admin@exemplo.test",
        // Hash leve só nos testes: o algoritmo e o formato são os mesmos da produção.
        "fisiovision.identity.argon2.memory-kib=1024",
        "fisiovision.identity.argon2.iterations=1",
        // O relógio dos testes não anda sozinho: o teto por minuto valeria para a bateria inteira.
        "fisiovision.identity.requests.account-per-minute=1000000",
        "fisiovision.identity.requests.visitor-per-minute=1000000",
    ],
)
@AutoConfigureMockMvc
@TestConstructor(autowireMode = TestConstructor.AutowireMode.ALL)
@Import(IntegrationTest.Fakes::class)
abstract class IntegrationTest {
    @TestConfiguration(proxyBeanMethods = false)
    class Fakes {
        @Bean
        @Primary
        fun testClock() = clock

        @Bean
        @Primary
        fun testMailbox() = mailbox

        /** Fontes inventadas, para os testes citarem sem depender do acervo. Dois contextos dividem o mesmo banco. */
        @Bean
        fun demoSources(db: DSLContext, transactions: TransactionTemplate) = ApplicationRunner {
            transactions.executeWithoutResult {
                mapOf(
                    "demo-superior" to "membro superior",
                    "demo-inferior" to "membro inferior",
                ).forEach { (id, topic) ->
                    db.execute(
                        "insert into source (id, type, title, rights, license) " +
                            "values (?, 'APOSTILA', ?, 'LICENCA_ABERTA', 'CC0 1.0') on conflict do nothing",
                        id,
                        "DEMO, não é conteúdo acadêmico: $topic",
                    )
                    db.execute(
                        "insert into source_file (sha256, source_id, file_name, page_count, pages_without_text) " +
                            "values (?, ?, 'demo.pdf', 200, 0) on conflict do nothing",
                        id.padEnd(64, '0'),
                        id,
                    )
                }
            }
        }
    }

    companion object {
        const val KEY = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
        val repoRoot: Path = Path.of(System.getProperty("fisiovision.repo-root"))
        val workDir: Path = Files.createTempDirectory("fisiovision-test")
        val clock = TestClock()
        val mailbox = TestMailbox()

        @JvmStatic
        @DynamicPropertySource
        fun properties(registry: DynamicPropertyRegistry) {
            // Relativo e em texto, como no application.yml: pega erro de conversão que um Path pronto esconderia.
            registry.add("fisiovision.content-dir") { "../content" }
            registry.add("fisiovision.media-dir") { workDir.resolve("media") }
            registry.add("fisiovision.database.path") { workDir.resolve("db/test.db") }
            registry.add("fisiovision.database.key") { KEY }
            registry.add("fisiovision.backup.dir") { workDir.resolve("backups") }
        }
    }
}

/** Relógio que o teste adianta, para testar prazo sem esperar. */
class TestClock : Clock() {
    @Volatile private var now: Instant = Instant.parse("2026-12-14T12:00:00Z")

    fun advance(duration: Duration) {
        now = now.plus(duration)
    }

    override fun instant(): Instant = now

    override fun getZone(): ZoneId = ZoneOffset.UTC

    override fun withZone(zone: ZoneId): Clock = this
}

data class Mail(val to: String, val subject: String, val text: String) {
    /** O segredo vem depois do `#` no link. */
    val token: String get() = Regex("#([A-Za-z0-9_-]{20,})").find(text)!!.groupValues[1]
}

class TestMailbox : Mailer {
    val sent = CopyOnWriteArrayList<Mail>()
    override val enabled = true

    override fun send(to: String, subject: String, text: String) {
        sent += Mail(to, subject, text)
    }

    fun last(to: String): Mail = sent.last { it.to == to }
}
