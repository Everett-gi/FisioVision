package br.com.fisiovision.content.questions

import br.com.fisiovision.content.shipped.ShippedDrafts
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/** Traz os simulados de `content/simulados` como rascunho. Entra depois das questões, que ele lista pelo id. */
@Component
@Order(7)
class QuizImporter(
    private val quizzes: QuizService,
    private val shipped: ShippedDrafts,
    private val json: JsonMapper,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val files = shipped.files("simulados").flatMap { json.readValue<List<QuizFile>>(it) }
        val created = shipped.importOnce("SIMULADO", files, QuizFile::id) { quizzes.importDraft(it.id, it.draft()) }
        if (created > 0) log.info("Simulados novos à espera da sua conferência: {}", created)
    }

    private data class QuizFile(
        val id: String,
        val title: String,
        val description: String?,
        val timeLimitMin: Int?,
        val questionIds: List<String>,
    ) {
        fun draft() = QuizDraft(title, description, timeLimitMin, questionIds)
    }
}
