package br.com.fisiovision.content.questions

import br.com.fisiovision.content.Choice
import br.com.fisiovision.content.Difficulty
import br.com.fisiovision.content.MatchPair
import br.com.fisiovision.content.QuestionBody
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.QuestionType
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.content.shipped.ShippedRef
import org.slf4j.LoggerFactory
import org.springframework.boot.ApplicationArguments
import org.springframework.boot.ApplicationRunner
import org.springframework.core.annotation.Order
import org.springframework.stereotype.Component
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue

/** Traz as questões de `content/questoes` como rascunho, com gabarito, explicação e página. */
@Component
@Order(4)
class QuestionImporter(
    private val questions: QuestionService,
    private val shipped: ShippedDrafts,
    private val json: JsonMapper,
) : ApplicationRunner {
    private val log = LoggerFactory.getLogger(javaClass)

    override fun run(args: ApplicationArguments) {
        val files = shipped.files("questoes").flatMap { json.readValue<List<QuestionFile>>(it) }
        val created = shipped.importOnce("QUESTAO", files, QuestionFile::id) {
            questions.importDraft(it.id, it.draft())
            true
        }
        if (created > 0) log.info("Questões novas à espera da sua conferência: {}", created)
    }

    private data class QuestionFile(
        val id: String,
        val type: QuestionType,
        val stem: String,
        val choices: List<Choice> = emptyList(),
        val pairs: List<MatchPair> = emptyList(),
        val statementTrue: Boolean? = null,
        val accepted: List<String> = emptyList(),
        val explanation: String?,
        val conceptId: String?,
        val taxonomyId: String?,
        val difficulty: Difficulty,
        val refs: List<ShippedRef>,
    ) {
        fun draft() = QuestionDraft(
            type,
            QuestionBody(stem, choices, pairs, statementTrue, accepted, explanation),
            conceptId,
            taxonomyId,
            difficulty,
            refs.map { QuestionRef(it.source, it.page, it.to) },
        )
    }
}
