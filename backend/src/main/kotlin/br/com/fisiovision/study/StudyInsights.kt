package br.com.fisiovision.study

import br.com.fisiovision.content.CardField
import br.com.fisiovision.content.StructureName
import br.com.fisiovision.content.StudyCards
import br.com.fisiovision.identity.UserZones
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.study.fsrs.Phase
import br.com.fisiovision.study.fsrs.Rating
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant

data class Option(val id: String, val cards: Int)

data class FieldOption(val field: CardField, val cards: Int)

data class FilterOptions(
    val regions: List<Option>,
    val systems: List<Option>,
    val topics: List<Option>,
    /** Só os tipos de cartão que existem na região, no assunto e no sistema escolhidos: são mais de vinte ao todo. */
    val fields: List<FieldOption>,
)

data class DayCount(val day: String, val cards: Int)

data class StudyOverview(
    val counts: QueueCounts,
    /** Cartões publicados dentro do filtro, e quantos deles a pessoa já começou. */
    val total: Int,
    val seen: Int,
    val answeredToday: Int,
    val newToday: Int,
    val reviewsToday: Int,
    val nextAt: String?,
    /** Revisões que vencem em cada um dos próximos 7 dias de estudo (o primeiro é hoje, com as atrasadas). */
    val forecast: List<DayCount>,
    val options: FilterOptions,
    val settings: StudySettings,
)

data class DayActivity(val day: String, val answers: Int, val newCards: Int, val studyMs: Long)

/** Lembrança nas revisões (não conta o primeiro contato nem os passos de aprendizado). */
data class RegionRecall(val regionId: String, val reviews: Int, val recalled: Int)

data class HardStructure(val conceptId: String, val structure: StructureName, val answers: Int, val forgotten: Int)

data class SessionSummary(
    val id: String,
    val startedAt: String,
    val endedAt: String,
    val answers: Int,
    val again: Int,
    val hard: Int,
    val good: Int,
    val easy: Int,
    val studyMs: Long,
)

data class StudyStats(
    val days: List<DayActivity>,
    val dueNow: Int,
    val overdue: Int,
    val regions: List<RegionRecall>,
    val hardest: List<HardStructure>,
    val sessions: List<SessionSummary>,
)

/**
 * Visão geral e estatísticas. Nada mede velocidade como sinal de domínio: o tempo aparece só como
 * duração da sessão (plano mestre, 3.6).
 */
@Service
@Transactional(readOnly = true)
class StudyInsights(
    private val study: StudyService,
    private val cards: StudyCards,
    private val store: ReviewStore,
    private val zones: UserZones,
    private val clock: Clock,
) {
    fun overview(userId: String, filter: StudyFilter): StudyOverview {
        val now = clock.instant()
        val queue = study.queue(userId, filter, now)
        val today = StudyDays.of(now, queue.zone)
        val all = cards.published()
        val progress = store.progress(userId)
        val reviewsByDay = all.filter(filter::matches)
            .mapNotNull { card -> progress[card.id]?.takeIf { it.contentRevision == card.contentRevision } }
            .filter { it.phase == Phase.REVISAO.name }
            .groupingBy { maxOf(today, StudyDays.of(Instant.parse(it.dueAt), queue.zone)) }
            .eachCount()
        val options = FilterOptions(
            regions = all.mapNotNull { it.regionId }.groupingBy { it }.eachCount().map { Option(it.key, it.value) },
            systems = all.mapNotNull { it.systemId }.groupingBy { it }.eachCount().map { Option(it.key, it.value) },
            topics = all.flatMap { it.topicIds }.groupingBy { it }.eachCount().map { Option(it.key, it.value) },
            fields = all.filter(filter.copy(field = null)::matches).groupingBy { it.field }.eachCount().toSortedMap()
                .map { FieldOption(it.key, it.value) },
        )
        return StudyOverview(
            counts = queue.counts(),
            total = queue.total,
            seen = queue.seen,
            answeredToday = store.reviewsSince(userId, today).size,
            newToday = queue.newToday,
            reviewsToday = queue.reviewsToday,
            nextAt = queue.learningLater.firstOrNull()?.progress?.dueAt,
            forecast = (0L until FORECAST_DAYS).map { offset ->
                val day = today.plusDays(offset)
                DayCount(day.toString(), reviewsByDay[day] ?: 0)
            },
            options = options,
            settings = queue.settings,
        )
    }

    fun stats(userId: String): StudyStats {
        val now = clock.instant()
        val zone = zones.of(userId)
        val today = StudyDays.of(now, zone)
        val reviews = store.reviewsSince(userId, today.minusDays(HISTORY_DAYS - 1))
        val published = cards.published().associateBy { it.id }
        val progress = store.progress(userId).values.filter {
            published[it.cardId]?.contentRevision ==
                it.contentRevision
        }
        val dayStart = StudyDays.start(today, zone).toDb()
        val dayEnd = StudyDays.end(now, zone).toDb()
        val nowDb = now.toDb()
        val recent = today.minusDays(RECALL_DAYS - 1).toString()

        val days = reviews.groupBy { it.studyDay }.map { (day, list) ->
            DayActivity(
                day,
                list.size,
                list.count {
                    it.phaseBefore == "NOVO"
                },
                list.sumOf { (it.durationMs ?: 0).toLong() },
            )
        }
        val regions = reviews.filter { it.phaseBefore == "REVISAO" && it.studyDay >= recent }
            .mapNotNull { review -> published[review.cardId]?.regionId?.let { it to review } }
            .groupBy({ it.first }) { it.second }
            .map { (region, list) -> RegionRecall(region, list.size, list.count { it.rating > Rating.ERREI.value }) }
        val hardest = reviews.mapNotNull { review -> published[review.cardId]?.let { it to review } }
            .groupBy { it.first.conceptId }
            .map { (conceptId, list) ->
                HardStructure(
                    conceptId,
                    list.first().first.structure,
                    list.size,
                    list.count {
                        it.second.rating ==
                            Rating.ERREI.value
                    },
                )
            }
            .filter { it.answers >= MIN_ANSWERS_FOR_DIFFICULTY && it.forgotten > 0 }
            .sortedWith(
                compareByDescending<HardStructure> {
                    it.forgotten.toDouble() / it.answers
                }.thenByDescending { it.forgotten },
            )
            .take(TOP)
        val sessions = reviews.groupBy { it.sessionId }.map { (id, list) ->
            SessionSummary(
                id, list.first().reviewedAt, list.last().reviewedAt, list.size,
                list.count {
                    it.rating == 1
                },
                list.count { it.rating == 2 }, list.count { it.rating == 3 },
                list.count {
                    it.rating ==
                        4
                },
                list.sumOf { (it.durationMs ?: 0).toLong() },
            )
        }.sortedByDescending { it.startedAt }.take(TOP * 2)
        return StudyStats(
            days = days.sortedBy { it.day },
            dueNow = progress.count {
                (it.phase == Phase.REVISAO.name && it.dueAt < dayEnd) ||
                    (it.phase != Phase.REVISAO.name && it.dueAt <= nowDb)
            },
            overdue = progress.count { it.phase == Phase.REVISAO.name && it.dueAt < dayStart },
            regions = regions.sortedBy { it.regionId },
            hardest = hardest,
            sessions = sessions,
        )
    }

    companion object {
        const val HISTORY_DAYS = 90L
        private const val FORECAST_DAYS = 7L
        private const val RECALL_DAYS = 30L
        private const val MIN_ANSWERS_FOR_DIFFICULTY = 4
        private const val TOP = 5
    }
}
