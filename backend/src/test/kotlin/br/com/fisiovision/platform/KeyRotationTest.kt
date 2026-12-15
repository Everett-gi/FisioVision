package br.com.fisiovision.platform

import br.com.fisiovision.platform.persistence.EncryptedSqlite
import br.com.fisiovision.platform.persistence.KeyRotation
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import java.nio.file.Files
import java.nio.file.Path
import java.sql.DriverManager

class KeyRotationTest {
    private val old = "1".repeat(64)
    private val new = "2".repeat(64)

    private fun query(sqlite: EncryptedSqlite, sql: String) =
        DriverManager.getConnection(sqlite.url, sqlite.connectionProperties()).use { c ->
            c.createStatement().use { s ->
                if (s.execute(sql)) {
                    s.resultSet.use {
                        it.next()
                        it.getString(1)
                    }
                } else {
                    null
                }
            }
        }

    @Test
    fun `troca a chave, guarda cópia com a antiga e não repete`(@TempDir dir: Path) {
        val path = dir.resolve("app.db")
        query(EncryptedSqlite(path, old), "create table t (v text)")
        query(EncryptedSqlite(path, old), "insert into t values ('dado de estudo')")

        KeyRotation.rotateIfNeeded(path, new, old, dir.resolve("backups"))

        assertThat(query(EncryptedSqlite(path, new), "select v from t")).isEqualTo("dado de estudo")
        assertThatThrownBy { query(EncryptedSqlite(path, old), "select v from t") }
        val copy = Files.list(dir.resolve("backups")).use { it.toList().single() }
        assertThat(query(EncryptedSqlite(copy, old), "select v from t")).isEqualTo("dado de estudo")

        // Reiniciar com as duas variáveis ainda definidas não troca de novo nem cria outra cópia.
        KeyRotation.rotateIfNeeded(path, new, old, dir.resolve("backups"))
        assertThat(Files.list(dir.resolve("backups")).use { it.count() }).isEqualTo(1)
    }

    @Test
    fun `chave errada nas duas variáveis para tudo sem estragar o banco`(@TempDir dir: Path) {
        val path = dir.resolve("app.db")
        query(EncryptedSqlite(path, old), "create table t (v text)")
        assertThatThrownBy {
            KeyRotation.rotateIfNeeded(path, new, "3".repeat(64), dir)
        }.hasMessageContaining("não abre")
        assertThat(query(EncryptedSqlite(path, old), "select count(*) from t")).isEqualTo("0")
    }
}
