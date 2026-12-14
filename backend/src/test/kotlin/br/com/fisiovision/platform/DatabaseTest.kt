package br.com.fisiovision.platform

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.platform.persistence.BackupService
import br.com.fisiovision.platform.persistence.DatabaseConfig
import br.com.fisiovision.platform.persistence.EncryptedSqlite
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.springframework.mock.env.MockEnvironment
import org.springframework.transaction.PlatformTransactionManager
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.sql.DriverManager
import java.sql.SQLException
import java.util.concurrent.Callable
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

class DatabaseTest(
    private val db: DSLContext,
    private val properties: FisioVisionProperties,
    private val backups: BackupService,
    transactions: PlatformTransactionManager,
) : IntegrationTest() {
    private val writing = TransactionTemplate(transactions)
    private val reading = TransactionTemplate(transactions).apply { isReadOnly = true }

    @Test
    fun `arquivo do banco é ilegível sem a chave`() {
        assertEncrypted(properties.database.path)
        val noKey = "jdbc:sqlite:${properties.database.path}"
        assertThatThrownBy { countRegions(DriverManager.getConnection(noKey)) }.isInstanceOf(SQLException::class.java)

        val wrongKey = EncryptedSqlite(properties.database.path, "f".repeat(EncryptedSqlite.KEY_HEX_LENGTH))
        assertThatThrownBy { open(wrongKey) }.isInstanceOf(SQLException::class.java)
    }

    @Test
    fun `WAL também não vaza texto em claro`() {
        val marker = "marcador-que-nao-pode-aparecer-no-disco"
        insertTopic("teste-wal", marker)
        Files.list(properties.database.path.parent).use { files ->
            files.forEach { file ->
                assertThat(
                    String(Files.readAllBytes(file), Charsets.ISO_8859_1),
                ).`as`(file.toString()).doesNotContain(marker)
            }
        }
    }

    @Test
    fun `conexões usam WAL e conferem chave estrangeira`() {
        assertThat(pragma("journal_mode")).isEqualTo("wal")
        assertThat(pragma("foreign_keys")).isEqualTo("1")
        assertThatThrownBy {
            db.execute(
                "insert into taxonomy_node (id, parent_id, kind, name, position) values ('x', 'nao-existe', 'TEMA', 'x', 1)",
            )
        }.hasMessageContaining("FOREIGN KEY")
    }

    @Test
    fun `transação de leitura não consegue escrever`() {
        assertThatThrownBy {
            reading.executeWithoutResult { db.execute("update taxonomy_node set name = 'x' where id = 'tronco'") }
        }.hasMessageContaining("readonly")
    }

    @Test
    fun `leitores e escritores concorrentes não recebem banco ocupado`() {
        val threads = 16
        val start = CountDownLatch(1)
        Executors.newFixedThreadPool(threads).use { pool ->
            val jobs = (0 until threads).map { n ->
                pool.submit(
                    Callable {
                        start.await()
                        repeat(20) { i ->
                            if (n % 4 == 0) {
                                writing.executeWithoutResult { insertTopic("concorrente-$n-$i", "t") }
                            } else {
                                reading.execute { db.fetchCount(db.selectOne().from("taxonomy_node")) }
                            }
                        }
                    },
                )
            }
            start.countDown()
            jobs.forEach { it.get(30, TimeUnit.SECONDS) }
        }
        val written = db.fetchValue("select count(*) from taxonomy_node where id like 'concorrente-%'")
        assertThat((written as Number).toInt()).isEqualTo(4 * 20)
    }

    @Test
    fun `backup sai cifrado, restaura os dados e não deixa arquivo parcial`() {
        insertTopic("antes-do-backup", "Gravado antes")
        val file = backups.backup()
        insertTopic("depois-do-backup", "Gravado depois")

        assertEncrypted(file)
        val restored = workDir.resolve("restaurado.db")
        Files.copy(file, restored)
        open(EncryptedSqlite(restored, KEY)).use { connection ->
            val ids = connection.createStatement().executeQuery(
                "select id from taxonomy_node where id like '%-do-backup'",
            )
            assertThat(
                generateSequence {
                    if (ids.next()) ids.getString(1) else null
                }.toList(),
            ).containsExactly("antes-do-backup")
        }
        Files.list(properties.backup.dir).use { files ->
            assertThat(files.map { it.fileName.toString() }).allMatch { it.endsWith("Z.db") }
        }
    }

    @Test
    fun `produção recusa a chave de desenvolvimento`() {
        val insecure = properties.copy(database = properties.database.copy(key = EncryptedSqlite.DEV_KEY))
        val prod = MockEnvironment().apply { setActiveProfiles("prod") }
        assertThatThrownBy {
            DatabaseConfig().encryptedSqlite(insecure, prod)
        }.hasMessageContaining("FISIOVISION_DB_KEY")
    }

    @Test
    fun `chave não aparece quando a configuração é impressa`() {
        assertThat(properties.toString()).doesNotContain(KEY)
    }

    private fun insertTopic(id: String, name: String) {
        db.execute(
            "insert into taxonomy_node (id, parent_id, kind, name, position) values (?, 'tronco', 'TEMA', ?, 99)",
            id,
            name,
        )
    }

    private fun pragma(name: String) = db.fetchValue("PRAGMA $name").toString()

    private fun open(sqlite: EncryptedSqlite) =
        DriverManager.getConnection(sqlite.url, sqlite.connectionProperties()).also(::countRegions)

    private fun countRegions(connection: java.sql.Connection) =
        connection.createStatement().executeQuery("select count(*) from taxonomy_node").next()

    private fun assertEncrypted(file: Path) {
        val header = Files.newInputStream(file).use { it.readNBytes(16) }
        assertThat(String(header, Charsets.ISO_8859_1)).doesNotStartWith("SQLite format 3")
    }
}
