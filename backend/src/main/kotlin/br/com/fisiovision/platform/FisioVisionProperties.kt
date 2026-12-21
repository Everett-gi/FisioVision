package br.com.fisiovision.platform

import org.springframework.boot.context.properties.ConfigurationProperties
import java.nio.file.Path

@ConfigurationProperties("fisiovision")
data class FisioVisionProperties(
    val contentDir: Path,
    /** Se os rascunhos de `content/` (fichas, questões, casos) entram ao subir. Os testes desligam. */
    val contentDrafts: Boolean = true,
    val mediaDir: Path,
    val database: Database,
    val backup: Backup,
) {
    data class Database(val path: Path, val key: String, val previousKey: String = "", val readPoolSize: Int = 4) {
        // data class imprime tudo por padrão; a chave não pode ir parar num log.
        override fun toString() = "Database(path=$path, key=***, readPoolSize=$readPoolSize)"
    }

    data class Backup(val dir: Path, val cron: String, val keep: Int = 14)
}
