package br.com.fisiovision.platform

import br.com.fisiovision.platform.persistence.V16__Cartoes_de_todo_tipo
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.sqlite.SQLiteConfig
import java.nio.file.Path
import java.sql.Connection
import java.sql.DriverManager

/** A tabela de cartões é refeita na V16. Quem já estudou não pode perder nada. */
class CardTableMigrationTest {
    private val properties = SQLiteConfig().apply { enforceForeignKeys(true) }.toProperties()

    private fun Connection.value(sql: String): Any? = createStatement().use { statement ->
        statement.executeQuery(sql).use { if (it.next()) it.getObject(1) else null }
    }

    private fun Connection.run(sql: String) = createStatement().use { it.execute(sql) }

    @Test
    fun `cartão, revisão e progresso atravessam a troca da tabela`(@TempDir dir: Path) {
        val url = "jdbc:sqlite:${dir.resolve("antes.db").toString().replace('\\', '/')}"
        fun flyway(target: String) = Flyway.configure()
            .dataSource(url, null, null)
            .locations("classpath:db/migration").javaMigrations(V16__Cartoes_de_todo_tipo())
            .target(target).load()
        flyway("14").migrate()
        val at = "'2026-12-20T12:00:00Z'"
        DriverManager.getConnection(url, properties).use {
            it.run("insert into anatomy_concept (id, name_en) values ('muscles--a', 'A'), ('skeleton--b', 'B')")
            it.run(
                "insert into content_item (id, kind, concept_id, created_at) values " +
                    "('i1', 'FICHA_ANATOMICA', 'muscles--a', $at), ('i2', 'FICHA_ANATOMICA', 'skeleton--b', $at)",
            )
            it.run(
                "insert into flashcard (id, item_id, field, state, content_revision, created_at, updated_at) " +
                    "values ('c1', 'i1', 'origem', 'PUBLICADO', 3, $at, $at)",
            )
            it.run(
                "insert into user_account (id, email, display_name, created_at) " +
                    "values ('u1', 'a@exemplo.test', 'A', $at)",
            )
            it.run(
                "insert into card_review (id, user_id, card_id, session_id, content_revision, ordinal, rating, " +
                    "reviewed_at, study_day, parameters_id, draw, phase_before, phase_after, stability_after, " +
                    "difficulty_after, due_after) values ('revisao-1', 'u1', 'c1', 'sessao-1', 3, 1, 3, $at, " +
                    "'2026-12-20', 'fsrs6-padrao-2026-12', 0.5, 'NOVO', 'REVISAO', 2.5, 5.0, $at)",
            )
            it.run(
                "insert into card_progress (user_id, card_id, content_revision, reviews, lapses, phase, stability, " +
                    "difficulty, due_at, last_review_at) values ('u1', 'c1', 3, 1, 0, 'REVISAO', 2.5, 5.0, $at, $at)",
            )
        }

        flyway("latest").migrate()
        DriverManager.getConnection(url, properties).use {
            assertThat(it.value("select state || content_revision from flashcard where id = 'c1'"))
                .isEqualTo("PUBLICADO3")
            assertThat(it.value("select count(*) from card_review r join flashcard f on f.id = r.card_id")).isEqualTo(1)
            assertThat(it.value("select stability from card_progress where card_id = 'c1'")).isEqualTo(2.5)
            assertThat(it.value("select count(*) from pragma_foreign_key_check")).isEqualTo(0)
            assertThat(it.value("select ficha_type from content_item where id = 'i1'")).isEqualTo("MUSCULO")
            assertThat(it.value("select ficha_type from content_item where id = 'i2'")).isEqualTo("OSSO")
            // Os campos novos cabem, e as travas antigas continuam.
            it.run(
                "insert into flashcard (id, item_id, field, state, created_at, updated_at) " +
                    "values ('c2', 'i1', 'lesao', 'RASCUNHO', $at, $at)",
            )
            assertThatThrownBy { it.run("delete from flashcard where id = 'c1'") }.hasMessageContaining("FOREIGN KEY")
            assertThatThrownBy {
                it.run(
                    "insert into flashcard (id, item_id, field, state, created_at, updated_at) " +
                        "values ('c3', 'i1', 'lesao', 'RASCUNHO', $at, $at)",
                )
            }.hasMessageContaining("UNIQUE")
        }
    }
}
