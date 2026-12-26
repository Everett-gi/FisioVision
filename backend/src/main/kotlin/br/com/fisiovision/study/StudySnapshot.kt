package br.com.fisiovision.study

import br.com.fisiovision.identity.Plans
import br.com.fisiovision.identity.UserZones
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/** Os números do agendador, para o aparelho marcar a próxima revisão igual ao servidor. */
data class SchedulerView(
    val parameters: List<Double>,
    val desiredRetention: Double,
    val learningStepsSeconds: List<Long>,
    val relearningStepsSeconds: List<Long>,
    val maximumInterval: Int,
    val fuzz: Boolean,
)

data class CardState(
    val cardId: String,
    val contentRevision: Int,
    val reviews: Int,
    val phase: String,
    val step: Int?,
    val stability: Double,
    val difficulty: Double,
    val dueAt: String,
    val lastReviewAt: String,
)

data class ReviewLine(
    val id: String,
    val cardId: String,
    val sessionId: String,
    val rating: Int,
    val reviewedAt: String,
    val studyDay: String,
    val durationMs: Int?,
    val phaseBefore: String,
)

data class StudySnapshot(
    val timezone: String,
    val paid: Boolean,
    val settings: StudySettings,
    val scheduler: SchedulerView,
    val cards: List<CardState>,
    /** As respostas dos últimos dias que as estatísticas mostram. */
    val reviews: List<ReviewLine>,
)

/** O estudo de uma pessoa, para levar no aparelho dela (ADR-0021). */
@Service
@Transactional(readOnly = true)
class StudySnapshots(
    private val study: StudyService,
    private val store: ReviewStore,
    private val zones: UserZones,
    private val plans: Plans,
    private val clock: Clock,
) {
    fun of(userId: String): StudySnapshot {
        val zone = zones.of(userId)
        val config = store.activeScheduler().fsrs.config
        val since = StudyDays.of(clock.instant(), zone).minusDays(StudyInsights.HISTORY_DAYS - 1)
        return StudySnapshot(
            timezone = zone.id,
            paid = plans.isPaid(userId),
            settings = study.settings(userId),
            scheduler = SchedulerView(
                config.parameters,
                config.desiredRetention,
                config.learningSteps.map { it.seconds },
                config.relearningSteps.map { it.seconds },
                config.maximumInterval,
                config.fuzz,
            ),
            cards = store.progress(userId).values.map {
                CardState(
                    it.cardId, it.contentRevision, it.reviews, it.phase, it.step, it.stability, it.difficulty,
                    it.dueAt, it.lastReviewAt,
                )
            },
            reviews = store.reviewsSince(userId, since).map {
                ReviewLine(
                    it.id,
                    it.cardId,
                    it.sessionId,
                    it.rating,
                    it.reviewedAt,
                    it.studyDay,
                    it.durationMs,
                    it.phaseBefore,
                )
            },
        )
    }
}
