package br.com.fisiovision.assessment

import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.persistence.schema.tables.references.ATTEMPT_QUESTION
import br.com.fisiovision.platform.persistence.schema.tables.references.QUIZ_ATTEMPT
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** Tentativas e respostas entram na exportação da LGPD e saem junto com a conta (cascata). */
@Component
class AssessmentPersonalData(private val db: DSLContext) : PersonalData {
    override val tables = setOf("quiz_attempt", "attempt_question")

    @Transactional(readOnly = true)
    override fun export(userId: String): Map<String, Any?> = mapOf(
        "questionarios" to db.select(
            QUIZ_ATTEMPT.ID, QUIZ_ATTEMPT.TITLE, QUIZ_ATTEMPT.MODE, QUIZ_ATTEMPT.QUIZ_ID, QUIZ_ATTEMPT.FILTERS,
            QUIZ_ATTEMPT.STARTED_AT, QUIZ_ATTEMPT.DEADLINE_AT, QUIZ_ATTEMPT.FINISHED_AT, QUIZ_ATTEMPT.FINISH_REASON,
            QUIZ_ATTEMPT.CORRECT, QUIZ_ATTEMPT.TOTAL,
        ).from(
            QUIZ_ATTEMPT,
        ).where(QUIZ_ATTEMPT.USER_ID.eq(userId)).orderBy(QUIZ_ATTEMPT.STARTED_AT).fetchMaps().map { attempt ->
            attempt + (
                "respostas" to db.select(
                    ATTEMPT_QUESTION.POSITION,
                    ATTEMPT_QUESTION.QUESTION_ID,
                    ATTEMPT_QUESTION.NUMBER,
                    ATTEMPT_QUESTION.ANSWER,
                    ATTEMPT_QUESTION.ANSWERED_AT,
                    ATTEMPT_QUESTION.CORRECT,
                ).from(ATTEMPT_QUESTION).where(ATTEMPT_QUESTION.ATTEMPT_ID.eq(attempt["id"] as String))
                    .orderBy(ATTEMPT_QUESTION.POSITION).fetchMaps()
                )
        },
    )
}
