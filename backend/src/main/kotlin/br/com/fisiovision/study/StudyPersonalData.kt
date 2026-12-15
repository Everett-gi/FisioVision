package br.com.fisiovision.study

import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.persistence.schema.tables.references.CARD_PROGRESS
import br.com.fisiovision.platform.persistence.schema.tables.references.CARD_REVIEW
import br.com.fisiovision.platform.persistence.schema.tables.references.STUDY_SETTINGS
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** O histórico de estudo entra na exportação da LGPD e sai junto com a conta (chave estrangeira em cascata). */
@Component
class StudyPersonalData(private val db: DSLContext) : PersonalData {
    override val tables = setOf("card_review", "card_progress", "study_settings")

    @Transactional(readOnly = true)
    override fun export(userId: String): Map<String, Any?> = mapOf(
        "estudo" to mapOf(
            "limitesDiarios" to db.select(STUDY_SETTINGS.NEW_PER_DAY, STUDY_SETTINGS.REVIEWS_PER_DAY)
                .from(STUDY_SETTINGS).where(STUDY_SETTINGS.USER_ID.eq(userId)).fetchMaps(),
            "progressoPorCartao" to db.select(
                CARD_PROGRESS.CARD_ID,
                CARD_PROGRESS.PHASE,
                CARD_PROGRESS.STABILITY,
                CARD_PROGRESS.DIFFICULTY,
                CARD_PROGRESS.DUE_AT,
                CARD_PROGRESS.LAST_REVIEW_AT,
                CARD_PROGRESS.REVIEWS,
                CARD_PROGRESS.LAPSES,
            ).from(CARD_PROGRESS).where(CARD_PROGRESS.USER_ID.eq(userId)).orderBy(CARD_PROGRESS.CARD_ID).fetchMaps(),
            "respostas" to db.select(
                CARD_REVIEW.CARD_ID, CARD_REVIEW.REVIEWED_AT, CARD_REVIEW.STUDY_DAY, CARD_REVIEW.RATING,
                CARD_REVIEW.DURATION_MS, CARD_REVIEW.SESSION_ID, CARD_REVIEW.PHASE_BEFORE, CARD_REVIEW.PHASE_AFTER,
                CARD_REVIEW.DUE_AFTER, CARD_REVIEW.PARAMETERS_ID,
            ).from(CARD_REVIEW).where(CARD_REVIEW.USER_ID.eq(userId)).orderBy(CARD_REVIEW.REVIEWED_AT).fetchMaps(),
        ),
    )
}
