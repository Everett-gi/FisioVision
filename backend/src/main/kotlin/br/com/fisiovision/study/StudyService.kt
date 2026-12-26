package br.com.fisiovision.study

import br.com.fisiovision.content.CardField
import br.com.fisiovision.content.StudyCard
import br.com.fisiovision.content.StudyCards
import br.com.fisiovision.identity.Plans
import br.com.fisiovision.identity.UserZones
import br.com.fisiovision.platform.persistence.schema.tables.records.CardProgressRecord
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import br.com.fisiovision.study.fsrs.Memory
import br.com.fisiovision.study.fsrs.Phase
import br.com.fisiovision.study.fsrs.Rating
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.ByteBuffer
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneId

data class StudyFilter(
    val region: String? = null,
    val topic: String? = null,
    val field: CardField? = null,
    val system: String? = null,
) {
    fun matches(card: StudyCard) = (region == null || card.regionId == region) &&
        (topic == null || topic in card.topicIds) && (field == null || card.field == field) &&
        (system == null || card.systemId == system)
}

/** Por que o cartão está na fila. */
enum class DueKind { NOVO, APRENDENDO, REVISAO, REAPRENDENDO }

data class DueInfo(
    val kind: DueKind,
    val dueAt: String?,
    /** Dias de atraso de uma revisão; zero se vence hoje. */
    val overdueDays: Long,
    val step: Int?,
    val steps: Int?,
)

data class AnswerPreview(val rating: Rating, val seconds: Long)

data class QueueCounts(val learning: Int, val review: Int, val new: Int)

data class NextCard(
    val card: StudyCard?,
    val due: DueInfo?,
    /** Devolva em [ReviewRequest.ordinal]: é a posição desta resposta no histórico do cartão. */
    val ordinal: Int?,
    val answers: List<AnswerPreview>,
    val counts: QueueCounts,
    /** Sem cartão agora: quando volta o próximo em aprendizado, se for ainda hoje. */
    val nextAt: String?,
)

data class ReviewOutcome(
    val id: String,
    val cardId: String,
    val rating: Rating,
    val phase: Phase,
    val dueAt: String,
    val intervalSeconds: Long,
    /** O mesmo envio chegou de novo e não foi contado outra vez. */
    val repeated: Boolean,
)

data class Answer(
    val id: String,
    val cardId: String,
    val sessionId: String,
    val rating: Rating,
    val ordinal: Int,
    val durationMs: Long?,
)

/** O que aconteceu com uma resposta que chegou depois. Só a primeira mudou alguma coisa. */
enum class LateAnswer { GRAVADA, REPETIDA, SUPERADA, FORA_DO_AR, CARTAO_MUDOU, RECUSADA }

/**
 * A fila do dia e o registro das respostas. A ordem: o que está em aprendizado e já venceu, depois as
 * revisões do dia (das mais atrasadas), depois os novos, até os limites diários de cada pessoa.
 */
@Service
@Transactional
class StudyService(
    private val cards: StudyCards,
    private val store: ReviewStore,
    private val zones: UserZones,
    private val plans: Plans,
    private val clock: Clock,
) {
    /**
     * [aheadDays] adianta o estudo (plano pago, ADR-0014): entram as revisões que venceriam nos próximos dias e
     * os cartões novos desses dias. O que se estuda adiantado conta para hoje.
     */
    @Transactional(readOnly = true)
    fun next(userId: String, filter: StudyFilter, aheadDays: Int = 0): NextCard {
        if (aheadDays !in 0..MAX_AHEAD_DAYS) {
            throw RuleException("ADIANTAR_INVALIDO", "Dá para adiantar de 1 a $MAX_AHEAD_DAYS dias.")
        }
        if (aheadDays > 0 && !plans.isPaid(userId)) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "PLANO_PAGO",
                "Adiantar o estudo dos próximos dias é do plano pago.",
            )
        }
        val now = clock.instant()
        val queue = queue(userId, filter, now, aheadDays)
        val pick = queue.learningDue.firstOrNull()
            ?: queue.reviewDue.firstOrNull()
            ?: queue.newCards.firstOrNull()
            ?: queue.learningAhead.firstOrNull()
        val counts = queue.counts()
        if (pick == null) {
            val later = queue.learningLater.firstOrNull()?.progress?.dueAt
            return NextCard(null, null, null, emptyList(), counts, later)
        }
        val scheduler = store.activeScheduler()
        val memory = pick.memory()
        val ordinal = pick.reviews + 1
        val draw = draw(userId, pick.card.id, pick.card.contentRevision, ordinal)
        val answers = Rating.entries.map { rating ->
            val due = scheduler.fsrs.review(memory, rating, now, draw).due!!
            AnswerPreview(rating, Duration.between(now, due).seconds)
        }
        val config = scheduler.fsrs.config
        val due = pick.dueInfo(now, queue.zone, config.learningSteps.size, config.relearningSteps.size)
        return NextCard(pick.card, due, ordinal, answers, counts, null)
    }

    /** Resposta idempotente: o mesmo `id` duas vezes conta uma. Duas abas no mesmo cartão: a segunda é recusada. */
    fun answer(userId: String, answer: Answer): ReviewOutcome {
        val now = clock.instant()
        store.review(answer.id)?.let { previous ->
            if (previous.userId != userId || previous.cardId != answer.cardId ||
                previous.rating != answer.rating.value
            ) {
                throw ApiException(
                    HttpStatus.CONFLICT,
                    "RESPOSTA_REPETIDA",
                    "Esta resposta já foi registrada com outro conteúdo.",
                )
            }
            val due = Instant.parse(previous.dueAfter)
            return ReviewOutcome(
                previous.id,
                previous.cardId,
                answer.rating,
                Phase.valueOf(previous.phaseAfter),
                previous.dueAfter,
                Duration.between(Instant.parse(previous.reviewedAt), due).seconds,
                repeated = true,
            )
        }
        val card = cards.published(answer.cardId)
            ?: throw NotFoundException("CARTAO_FORA_DO_AR", "Este cartão saiu do ar. Siga para o próximo.")
        val current = store.progress(userId, card.id)?.takeIf { it.contentRevision == card.contentRevision }
        val expected = (current?.reviews ?: 0) + 1
        if (answer.ordinal != expected) {
            throw ApiException(
                HttpStatus.CONFLICT,
                "CARTAO_JA_RESPONDIDO",
                "Este cartão já foi respondido em outra aba ou aparelho. Siga para o próximo.",
            )
        }
        return record(userId, card, answer, current, now)
    }

    /**
     * Resposta dada sem internet: vale a hora em que foi dada ([at]). Se o cartão também foi respondido em outro aparelho,
     * as duas contam, na ordem do tempo; a que é mais velha do que a última já gravada não muda mais nada.
     */
    fun answerLate(userId: String, answer: Answer, contentRevision: Int, at: Instant): LateAnswer {
        store.review(answer.id)?.let {
            return if (it.userId == userId && it.cardId == answer.cardId) LateAnswer.REPETIDA else LateAnswer.RECUSADA
        }
        val card = cards.published(answer.cardId) ?: return LateAnswer.FORA_DO_AR
        if (card.contentRevision != contentRevision) return LateAnswer.CARTAO_MUDOU
        val current = store.progress(userId, card.id)?.takeIf { it.contentRevision == card.contentRevision }
        if (current != null && at.toDb() <= current.lastReviewAt) return LateAnswer.SUPERADA
        record(userId, card, answer, current, at)
        return LateAnswer.GRAVADA
    }

    private fun record(
        userId: String,
        card: StudyCard,
        answer: Answer,
        current: CardProgressRecord?,
        now: Instant,
    ): ReviewOutcome {
        val expected = (current?.reviews ?: 0) + 1
        val scheduler = store.activeScheduler()
        val before = current?.toMemory() ?: Memory.NEW
        val draw = draw(userId, card.id, card.contentRevision, expected)
        val after = scheduler.fsrs.review(before, answer.rating, now, draw)
        val zone = zones.of(userId)
        val phaseBefore = if (current == null) "NOVO" else current.phase
        val review = store.newReview().apply {
            id = answer.id
            this.userId = userId
            cardId = card.id
            sessionId = answer.sessionId
            contentRevision = card.contentRevision
            ordinal = expected
            rating = answer.rating.value
            reviewedAt = now.toDb()
            studyDay = StudyDays.of(now, zone).toString()
            durationMs = answer.durationMs?.coerceIn(0, MAX_DURATION_MS)?.toInt()
            parametersId = scheduler.parametersId
            this.draw = draw
            retrievability = current?.let { scheduler.fsrs.retrievability(before, now) }
            this.phaseBefore = phaseBefore
            phaseAfter = after.phase.name
            stepAfter = after.step
            stabilityAfter = after.stability!!
            difficultyAfter = after.difficulty!!
            dueAfter = after.due!!.toDb()
        }
        val progress = store.newProgress().apply {
            this.userId = userId
            cardId = card.id
            contentRevision = card.contentRevision
            reviews = expected
            lapses = (current?.lapses ?: 0) + if (phaseBefore == "REVISAO" && answer.rating == Rating.ERREI) 1 else 0
            phase = after.phase.name
            step = after.step
            stability = after.stability!!
            difficulty = after.difficulty!!
            dueAt = after.due!!.toDb()
            lastReviewAt = now.toDb()
        }
        store.record(review, progress)
        return ReviewOutcome(
            answer.id,
            card.id,
            answer.rating,
            after.phase,
            after.due!!.toDb(),
            Duration.between(now, after.due).seconds,
            repeated = false,
        )
    }

    /** Os limites que valem: no plano grátis, os cartões novos do dia param em [FREE_NEW_PER_DAY]. */
    @Transactional(readOnly = true)
    fun settings(userId: String): StudySettings {
        val saved = store.settings(userId)
        if (plans.isPaid(userId) || saved.newPerDay <= FREE_NEW_PER_DAY) return saved
        return saved.copy(newPerDay = FREE_NEW_PER_DAY)
    }

    fun saveSettings(userId: String, settings: StudySettings): StudySettings {
        if (settings.newPerDay > FREE_NEW_PER_DAY && !plans.isPaid(userId)) {
            throw RuleException(
                "LIMITE_DO_PLANO",
                "No plano grátis, são até $FREE_NEW_PER_DAY cartões novos por dia.",
            )
        }
        store.saveSettings(userId, settings)
        return settings(userId)
    }

    internal fun queue(userId: String, filter: StudyFilter, now: Instant, aheadDays: Int = 0): Queue {
        val zone = zones.of(userId)
        val settings = settings(userId)
        val today = StudyDays.of(now, zone)
        val (newToday, reviewsToday) = store.dayCounts(userId, today)
        val dayEnd = StudyDays.end(now, zone)
        // Adiantar N dias: a fila vai até o fim do N-ésimo dia seguinte, e os limites somam os desses dias.
        val days = 1 + aheadDays
        val reviewsUntil = StudyDays.start(today.plusDays(days.toLong()), zone).toDb()
        val progress = store.progress(userId)
        val entries = cards.published().filter(filter::matches).map { card ->
            Entry(card, progress[card.id]?.takeIf { it.contentRevision == card.contentRevision })
        }
        val (fresh, started) = entries.partition { it.progress == null }
        val learning = started.filter { it.progress!!.phase != Phase.REVISAO.name }.sortedBy { it.progress!!.dueAt }
        val nowDb = now.toDb()
        val aheadLimit = now.plus(LEARN_AHEAD).toDb()
        val dayEndDb = dayEnd.toDb()
        return Queue(
            zone = zone,
            learningDue = learning.filter { it.progress!!.dueAt <= nowDb },
            learningAhead = learning.filter { it.progress!!.dueAt in nowDb..aheadLimit && it.progress.dueAt > nowDb },
            learningLater = learning.filter { it.progress!!.dueAt in nowDb..dayEndDb && it.progress.dueAt > nowDb },
            reviewDue = started.filter {
                it.progress!!.phase == Phase.REVISAO.name && it.progress.dueAt < reviewsUntil
            }
                .sortedBy { it.progress!!.dueAt }
                .take(maxOf(0, settings.reviewsPerDay * days - reviewsToday)),
            newCards = fresh.sortedBy { order(userId, it.card.id) }
                .take(maxOf(0, settings.newPerDay * days - newToday)),
            total = entries.size,
            seen = started.size,
            newToday = newToday,
            reviewsToday = reviewsToday,
            settings = settings,
        )
    }

    internal data class Entry(val card: StudyCard, val progress: CardProgressRecord?) {
        val reviews get() = progress?.reviews ?: 0

        fun memory() = progress?.toMemory() ?: Memory.NEW

        fun dueInfo(now: Instant, zone: ZoneId, learningSteps: Int, relearningSteps: Int): DueInfo {
            val p = progress ?: return DueInfo(DueKind.NOVO, null, 0, null, null)
            val due = Instant.parse(p.dueAt)
            val kind = DueKind.valueOf(p.phase)
            val overdue = if (kind == DueKind.REVISAO) {
                maxOf(0, StudyDays.of(now, zone).toEpochDay() - StudyDays.of(due, zone).toEpochDay())
            } else {
                0
            }
            val steps = when (kind) {
                DueKind.APRENDENDO -> learningSteps
                DueKind.REAPRENDENDO -> relearningSteps
                else -> null
            }
            return DueInfo(kind, p.dueAt, overdue, p.step?.let { it + 1 }, steps)
        }
    }

    internal data class Queue(
        val zone: ZoneId,
        val learningDue: List<Entry>,
        val learningAhead: List<Entry>,
        val learningLater: List<Entry>,
        val reviewDue: List<Entry>,
        val newCards: List<Entry>,
        val total: Int,
        val seen: Int,
        val newToday: Int,
        val reviewsToday: Int,
        val settings: StudySettings,
    ) {
        fun counts() = QueueCounts(learningDue.size, reviewDue.size, newCards.size)
    }

    companion object {
        /** Cartões novos por dia no plano grátis. O padrão de todo mundo já é este. */
        const val FREE_NEW_PER_DAY = 20

        /** No plano pago, quantos dias dá para adiantar de uma vez. */
        const val MAX_AHEAD_DAYS = 7

        /** Sem mais nada para estudar, o cartão em aprendizado que volta em até 20 minutos já pode vir. */
        private val LEARN_AHEAD: Duration = Duration.ofMinutes(20)
        private const val MAX_DURATION_MS = 600_000L
    }
}

fun CardProgressRecord.toMemory() = Memory(
    Phase.valueOf(phase),
    step,
    stability,
    difficulty,
    Instant.parse(dueAt),
    Instant.parse(lastReviewAt),
)

/**
 * Número em [0, 1) que espalha os intervalos longos. Sai do hash da pessoa, do cartão e da posição da
 * resposta: não há sorteio guardado em lugar nenhum, a prévia dos botões bate com o que é gravado, e o
 * histórico pode ser recalculado.
 */
fun draw(userId: String, cardId: String, revision: Int, ordinal: Int): Double {
    val hash = MessageDigest.getInstance("SHA-256").digest("$userId|$cardId|$revision|$ordinal".toByteArray())
    return (ByteBuffer.wrap(hash).long ushr 11).toDouble() / (1L shl 53)
}

/** Ordem dos cartões novos: estável para cada pessoa, mas espalhada, para não vir o mesmo músculo quatro vezes seguidas. */
private fun order(userId: String, cardId: String): Long =
    ByteBuffer.wrap(MessageDigest.getInstance("SHA-256").digest("$userId|$cardId".toByteArray())).long
