package br.com.fisiovision.platform.persistence

import br.com.fisiovision.platform.FisioVisionProperties
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import java.nio.file.Files
import java.nio.file.Path
import java.nio.file.StandardCopyOption.ATOMIC_MOVE
import java.sql.DriverManager
import java.time.Clock
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter

/**
 * Cópia consistente com a aplicação no ar. `VACUUM INTO` lê uma foto do banco, inclui o que está
 * no WAL e grava a cópia com a mesma cifra e a mesma chave.
 */
@Service
class BackupService(
    private val sqlite: EncryptedSqlite,
    private val properties: FisioVisionProperties,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    @Scheduled(cron = "\${fisiovision.backup.cron}")
    fun scheduledBackup() {
        val file = backup()
        prune()
        log.info("Backup concluído: {} ({} bytes)", file.fileName, Files.size(file))
    }

    fun backup(): Path {
        val dir = Files.createDirectories(properties.backup.dir.toAbsolutePath().normalize())
        val target = dir.resolve("fisiovision-${STAMP.format(clock.instant())}.db")
        val partial = dir.resolve("${target.fileName}.parcial")
        Files.deleteIfExists(partial)
        DriverManager.getConnection(sqlite.url, sqlite.connectionProperties()).use { connection ->
            connection.prepareStatement("VACUUM INTO ?").use {
                it.setString(1, partial.toString())
                it.execute()
            }
        }
        verify(partial)
        // Só ganha o nome final depois de conferido: arquivo pela metade nunca parece backup bom.
        return Files.move(partial, target, ATOMIC_MOVE)
    }

    /** Backup que não abre não é backup: confere integridade e chaves estrangeiras na própria cópia. */
    private fun verify(file: Path) {
        val copy = EncryptedSqlite(file, properties.database.key)
        DriverManager.getConnection(copy.url, copy.connectionProperties()).use { connection ->
            connection.createStatement().use { statement ->
                val integrity = statement.executeQuery("PRAGMA integrity_check").use {
                    it.next()
                    it.getString(1)
                }
                check(integrity == "ok") { "Backup corrompido: $integrity" }
                statement.executeQuery("PRAGMA foreign_key_check").use {
                    check(!it.next()) { "Backup com referência quebrada" }
                }
                // Volta a um arquivo só, sem -wal ao lado, para poder ser copiado para outro lugar.
                statement.execute("PRAGMA journal_mode = DELETE")
            }
        }
    }

    private fun prune() {
        val backups = Files.list(properties.backup.dir).use { files ->
            files.filter { it.fileName.toString().matches(BACKUP_NAME) }.sorted(Comparator.reverseOrder()).toList()
        }
        backups.drop(properties.backup.keep).forEach(Files::delete)
    }

    private companion object {
        val STAMP: DateTimeFormatter = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmssSSS'Z'").withZone(ZoneOffset.UTC)
        val BACKUP_NAME = Regex("""fisiovision-\d{8}T\d{9}Z\.db""")
    }
}
