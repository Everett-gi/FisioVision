@file:Suppress("ktlint:standard:class-naming")

package br.com.fisiovision.platform.persistence

import org.flywaydb.core.api.migration.BaseJavaMigration
import org.flywaydb.core.api.migration.Context
import org.springframework.stereotype.Component
import java.sql.Connection

/**
 * O cartão passa a aceitar os campos de todo tipo de ficha (ADR-0019). A lista de campos estava num CHECK, e o SQLite
 * só muda um CHECK refazendo a tabela. Revisões e progresso apontam para ela, então a troca segue a receita oficial
 * (sqlite.org/lang_altertable.html#otheralter): chaves estrangeiras desligadas, tudo numa transação, e nada é gravado
 * se sobrar uma referência quebrada ou faltar um cartão. Daqui em diante a lista mora em `CardField`.
 */
@Component
class V16__Cartoes_de_todo_tipo : BaseJavaMigration() {
    // PRAGMA foreign_keys não faz nada dentro de uma transação.
    override fun canExecuteInTransaction() = false

    override fun migrate(context: Context) {
        val connection = context.connection
        connection.run("PRAGMA foreign_keys = OFF")
        try {
            connection.autoCommit = false
            rebuild(connection)
            connection.commit()
        } catch (e: Exception) {
            connection.rollback()
            throw e
        } finally {
            connection.autoCommit = true
            connection.run("PRAGMA foreign_keys = ON")
        }
    }

    private fun rebuild(connection: Connection) {
        val before = connection.count("SELECT count(*) FROM flashcard")
        connection.run(
            """
            CREATE TABLE flashcard_nova (
                id               TEXT    NOT NULL PRIMARY KEY,
                item_id          TEXT    NOT NULL REFERENCES content_item (id) ON DELETE RESTRICT,
                field            TEXT    NOT NULL CHECK (length(field) BETWEEN 1 AND 40),
                state            TEXT    NOT NULL CHECK (state IN ('RASCUNHO', 'PUBLICADO', 'ARQUIVADO')),
                content_revision INTEGER NOT NULL DEFAULT 1 CHECK (content_revision > 0),
                created_at       TEXT    NOT NULL,
                created_by       TEXT,
                updated_at       TEXT    NOT NULL,
                published_at     TEXT,
                published_by     TEXT,
                UNIQUE (item_id, field)
            ) STRICT
            """.trimIndent(),
        )
        connection.run("INSERT INTO flashcard_nova ($COLUMNS) SELECT $COLUMNS FROM flashcard")
        connection.run("DROP TABLE flashcard")
        connection.run("ALTER TABLE flashcard_nova RENAME TO flashcard")
        connection.run("CREATE INDEX idx_flashcard_state ON flashcard (state)")
        check(connection.count("SELECT count(*) FROM flashcard") == before) { "Cartão perdido na troca da tabela" }
        check(connection.count("SELECT count(*) FROM pragma_foreign_key_check") == 0) { "Referência quebrada na troca" }
    }

    private fun Connection.run(sql: String) = createStatement().use { it.execute(sql) }

    private fun Connection.count(sql: String) = createStatement().use { statement ->
        statement.executeQuery(sql).use {
            it.next()
            it.getInt(1)
        }
    }

    private companion object {
        const val COLUMNS = "id, item_id, field, state, content_revision, created_at, created_by, updated_at, " +
            "published_at, published_by"
    }
}
