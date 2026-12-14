package br.com.fisiovision

import org.springframework.boot.test.context.SpringBootTest
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc
import org.springframework.test.context.DynamicPropertyRegistry
import org.springframework.test.context.DynamicPropertySource
import org.springframework.test.context.TestConstructor
import java.nio.file.Files
import java.nio.file.Path

/** Sobe a aplicação inteira sobre um SQLite real e cifrado. Nada de H2. */
@SpringBootTest(properties = ["springdoc.api-docs.enabled=true", "fisiovision.backup.cron=-"])
@AutoConfigureMockMvc
@TestConstructor(autowireMode = TestConstructor.AutowireMode.ALL)
abstract class IntegrationTest {
    companion object {
        const val KEY = "a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90"
        val repoRoot: Path = Path.of(System.getProperty("fisiovision.repo-root"))
        val workDir: Path = Files.createTempDirectory("fisiovision-test")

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
