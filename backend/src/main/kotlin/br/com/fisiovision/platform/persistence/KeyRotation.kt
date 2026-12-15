package br.com.fisiovision.platform.persistence

import org.slf4j.LoggerFactory
import java.nio.file.Files
import java.nio.file.Path
import java.sql.DriverManager
import java.sql.SQLException

/**
 * Troca a chave do banco ao iniciar, quando `FISIOVISION_DB_PREVIOUS_KEY` está definida e o banco ainda
 * abre só com ela. Antes de mexer, guarda uma cópia com a chave antiga. Ver docs/OPERATIONS.md.
 */
object KeyRotation {
    private val log = LoggerFactory.getLogger(javaClass)

    fun rotateIfNeeded(path: Path, key: String, previousKey: String, backupDir: Path) {
        if (previousKey.isBlank() || !Files.exists(path) || opens(EncryptedSqlite(path, key))) return
        val old = EncryptedSqlite(path, previousKey)
        check(opens(old)) { "O banco não abre nem com FISIOVISION_DB_KEY nem com FISIOVISION_DB_PREVIOUS_KEY" }

        val copy = Files.createDirectories(
            backupDir,
        ).resolve("antes-da-troca-de-chave-${System.currentTimeMillis()}.db")
        DriverManager.getConnection(old.url, old.connectionProperties()).use { connection ->
            connection.createStatement().use { statement ->
                statement.execute("VACUUM INTO '${copy.toString().replace("'", "''")}'")
                // A troca regrava o arquivo inteiro e não funciona em WAL.
                statement.execute("PRAGMA wal_checkpoint(TRUNCATE)")
                statement.execute("PRAGMA journal_mode = DELETE")
                statement.execute("PRAGMA rekey = \"x'${key.lowercase()}'\"")
            }
        }
        check(opens(EncryptedSqlite(path, key))) { "A troca de chave não se confirmou. A cópia antiga está em $copy" }
        log.info("Chave do banco trocada. Cópia com a chave anterior: {}", copy.fileName)
    }

    private fun opens(sqlite: EncryptedSqlite): Boolean = try {
        DriverManager.getConnection(sqlite.url, sqlite.connectionProperties()).use { connection ->
            connection.createStatement().use { it.executeQuery("SELECT count(*) FROM sqlite_master").next() }
        }
    } catch (_: SQLException) {
        false
    }
}
