package br.com.fisiovision.study

import br.com.fisiovision.platform.persistence.schema.tables.records.CardProgressRecord
import br.com.fisiovision.platform.persistence.schema.tables.records.CardReviewRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.CARD_PROGRESS
import br.com.fisiovision.platform.persistence.schema.tables.references.CARD_REVIEW
import br.com.fisiovision.platform.persistence.schema.tables.references.SRS_PARAMETERS
import br.com.fisiovision.platform.persistence.schema.tables.references.STUDY_SETTINGS
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.study.fsrs.Fsrs
import br.com.fisiovision.study.fsrs.FsrsConfig
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.time.Duration
import java.time.LocalDate
import java.util.concurrent.ConcurrentHashMap

data class StudySettings(val newPerDay: Int, val reviewsPerDay: Int) {
    companion object {
        val DEFAULT = StudySettings(newPerDay = 20, reviewsPerDay = 200)
    }
}

/** Uma linha de `srs_parameters` transformada em agendador. */
data class Scheduler(val parametersId: String, val algorithm: String, val fsrs: Fsrs)

private data class ConfigJson(
    val parameters: List<Double>,
    val desiredRetention: Double,
    val learningStepsSeconds: List<Long>,
    val relearningStepsSeconds: List<Long>,
    val maximumInterval: Int,
    val fuzz: Boolean,
)

/** Tabelas do estudo. Toda consulta leva o dono: nenhuma lê dado de outra pessoa. */
@Repository
@Transactional
class ReviewStore(private val db: DSLContext, private val json: JsonMapper, private val clock: Clock) {
    // Linha de parâmetros usada não muda (gatilho no banco), então pode ficar em memória.
    private val schedulers = ConcurrentHashMap<String, Scheduler>()

    @Transactional(readOnly = true)
    fun activeScheduler(): Scheduler {
        val id = db.select(SRS_PARAMETERS.ID).from(SRS_PARAMETERS).where(SRS_PARAMETERS.ACTIVE.eq(1))
            .fetchOne(SRS_PARAMETERS.ID) ?: error("Nenhum parâmetro de agendamento ativo")
        return scheduler(id)
    }

    @Transactional(readOnly = true)
    fun scheduler(id: String): Scheduler = schedulers.getOrPut(id) {
        val row = db.fetchOne(SRS_PARAMETERS, SRS_PARAMETERS.ID.eq(id)) ?: error("Parâmetros $id não existem")
        val c: ConfigJson = json.readValue(row.config)
        val config = FsrsConfig(
            c.parameters,
            c.desiredRetention,
            c.learningStepsSeconds.map(Duration::ofSeconds),
            c.relearningStepsSeconds.map(Duration::ofSeconds),
            c.maximumInterval,
            c.fuzz,
        )
        Scheduler(row.id, row.algorithm, Fsrs(config))
    }

    @Transactional(readOnly = true)
    fun settings(userId: String): StudySettings = db.fetchOne(STUDY_SETTINGS, STUDY_SETTINGS.USER_ID.eq(userId))?.let {
        StudySettings(it.newPerDay, it.reviewsPerDay)
    }
        ?: StudySettings.DEFAULT

    fun saveSettings(userId: String, settings: StudySettings) {
        val now = clock.instant().toDb()
        db.insertInto(STUDY_SETTINGS)
            .set(STUDY_SETTINGS.USER_ID, userId).set(STUDY_SETTINGS.NEW_PER_DAY, settings.newPerDay)
            .set(STUDY_SETTINGS.REVIEWS_PER_DAY, settings.reviewsPerDay).set(STUDY_SETTINGS.UPDATED_AT, now)
            .onConflict(STUDY_SETTINGS.USER_ID).doUpdate()
            .set(
                STUDY_SETTINGS.NEW_PER_DAY,
                settings.newPerDay,
            ).set(STUDY_SETTINGS.REVIEWS_PER_DAY, settings.reviewsPerDay)
            .set(STUDY_SETTINGS.UPDATED_AT, now)
            .execute()
    }

    @Transactional(readOnly = true)
    fun progress(userId: String): Map<String, CardProgressRecord> =
        db.selectFrom(CARD_PROGRESS).where(CARD_PROGRESS.USER_ID.eq(userId)).fetch().associateBy { it.cardId }

    @Transactional(readOnly = true)
    fun progress(userId: String, cardId: String): CardProgressRecord? =
        db.fetchOne(CARD_PROGRESS, CARD_PROGRESS.USER_ID.eq(userId), CARD_PROGRESS.CARD_ID.eq(cardId))

    @Transactional(readOnly = true)
    fun review(id: String): CardReviewRecord? = db.fetchOne(CARD_REVIEW, CARD_REVIEW.ID.eq(id))

    /** Grava a resposta e o novo estado juntos. */
    fun record(review: CardReviewRecord, progress: CardProgressRecord) {
        db.executeInsert(review)
        db.insertInto(CARD_PROGRESS).set(progress)
            .onConflict(CARD_PROGRESS.USER_ID, CARD_PROGRESS.CARD_ID).doUpdate().set(progress)
            .execute()
    }

    /** Respostas do dia de estudo: cartões novos vistos e revisões feitas, para os limites diários. */
    @Transactional(readOnly = true)
    fun dayCounts(userId: String, day: LocalDate): Pair<Int, Int> {
        val r = CARD_REVIEW
        val row = db.select(
            DSL.countDistinct(r.CARD_ID).filterWhere(r.PHASE_BEFORE.eq("NOVO")),
            DSL.count().filterWhere(r.PHASE_BEFORE.eq("REVISAO")),
        ).from(r).where(r.USER_ID.eq(userId), r.STUDY_DAY.eq(day.toString())).fetchOne()!!
        return row.value1() to row.value2()
    }

    @Transactional(readOnly = true)
    fun reviewsSince(userId: String, day: LocalDate): List<CardReviewRecord> = db.selectFrom(CARD_REVIEW)
        .where(CARD_REVIEW.USER_ID.eq(userId), CARD_REVIEW.STUDY_DAY.ge(day.toString()))
        .orderBy(CARD_REVIEW.REVIEWED_AT).fetch()

    @Transactional(readOnly = true)
    fun history(userId: String): List<CardReviewRecord> = db.selectFrom(CARD_REVIEW)
        .where(CARD_REVIEW.USER_ID.eq(userId))
        .orderBy(CARD_REVIEW.CARD_ID, CARD_REVIEW.CONTENT_REVISION, CARD_REVIEW.ORDINAL).fetch()

    @Transactional(readOnly = true)
    fun countReviews(userId: String): Int = db.fetchCount(CARD_REVIEW, CARD_REVIEW.USER_ID.eq(userId))

    fun newReview() = db.newRecord(CARD_REVIEW)

    fun newProgress() = db.newRecord(CARD_PROGRESS)
}
