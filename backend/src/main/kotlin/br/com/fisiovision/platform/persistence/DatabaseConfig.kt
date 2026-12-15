package br.com.fisiovision.platform.persistence

import br.com.fisiovision.platform.FisioVisionProperties
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.springframework.beans.factory.annotation.Qualifier
import org.springframework.boot.flyway.autoconfigure.FlywayDataSource
import org.springframework.context.annotation.Bean
import org.springframework.context.annotation.Configuration
import org.springframework.context.annotation.Primary
import org.springframework.core.env.Environment
import org.springframework.core.env.Profiles
import org.springframework.jdbc.datasource.DriverManagerDataSource
import org.springframework.jdbc.datasource.LazyConnectionDataSourceProxy
import java.nio.file.Files
import javax.sql.DataSource

/**
 * SQLite aceita um escritor por vez e muitos leitores (WAL). O pool reflete isso:
 * uma conexão de escrita, várias de leitura. `@Transactional(readOnly = true)` escolhe a leitura.
 */
@Configuration(proxyBeanMethods = false)
class DatabaseConfig {
    @Bean
    fun encryptedSqlite(properties: FisioVisionProperties, environment: Environment): EncryptedSqlite {
        val database = properties.database
        check(database.key != EncryptedSqlite.DEV_KEY || !environment.acceptsProfiles(Profiles.of("prod"))) {
            "A chave de desenvolvimento não pode ser usada em produção. Defina FISIOVISION_DB_KEY."
        }
        Files.createDirectories(database.path.toAbsolutePath().parent)
        KeyRotation.rotateIfNeeded(database.path, database.key, database.previousKey, properties.backup.dir)
        return EncryptedSqlite(database.path, database.key)
    }

    @Bean(defaultCandidate = false)
    fun writeDataSource(sqlite: EncryptedSqlite): HikariDataSource = pool(sqlite, "escrita", size = 1, readOnly = false)

    @Bean(defaultCandidate = false)
    fun readDataSource(sqlite: EncryptedSqlite, properties: FisioVisionProperties): HikariDataSource =
        pool(sqlite, "leitura", size = properties.database.readPoolSize, readOnly = true)

    @Bean
    @Primary
    fun dataSource(
        @Qualifier("writeDataSource") write: DataSource,
        @Qualifier("readDataSource") read: DataSource,
    ): DataSource = LazyConnectionDataSourceProxy(write).apply { setReadOnlyDataSource(read) }

    // O Flyway abre mais de uma conexão; com o pool de escrita de 1 ele esperaria por si mesmo.
    @Bean(defaultCandidate = false)
    @FlywayDataSource
    fun flywayDataSource(sqlite: EncryptedSqlite): DataSource =
        DriverManagerDataSource(sqlite.url, sqlite.connectionProperties())

    private fun pool(sqlite: EncryptedSqlite, name: String, size: Int, readOnly: Boolean) = HikariDataSource(
        HikariConfig().apply {
            poolName = "sqlite-$name"
            jdbcUrl = sqlite.url
            dataSourceProperties = sqlite.connectionProperties(readOnly)
            maximumPoolSize = size
            connectionTimeout = 10_000
            // Abre só no primeiro uso, depois que o Flyway já criou o banco.
            initializationFailTimeout = -1
            minimumIdle = 0
            // O próprio SQLite recusa escrita nesta conexão, mesmo se o código errar.
            if (readOnly) connectionInitSql = "PRAGMA query_only = ON"
        },
    )
}
