package br.com.fisiovision.study.fsrs

import java.time.Duration
import java.time.Instant
import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** As quatro respostas do aluno, na ordem do FSRS. */
enum class Rating(val value: Int) {
    ERREI(1),
    DIFICIL(2),
    BOM(3),
    FACIL(4),
}

enum class Phase(val value: Int) {
    APRENDENDO(1),
    REVISAO(2),
    REAPRENDENDO(3),
}

/**
 * O que o agendador sabe de um cartão para uma pessoa. Cartão novo: [NEW].
 * Estabilidade em dias; dificuldade de 1 a 10.
 */
data class Memory(
    val phase: Phase,
    val step: Int?,
    val stability: Double?,
    val difficulty: Double?,
    val due: Instant?,
    val lastReview: Instant?,
) {
    companion object {
        val NEW = Memory(Phase.APRENDENDO, 0, null, null, null, null)
    }
}

private const val STABILITY_MIN = 0.001

// Limites de cada parâmetro, os mesmos da referência.
private val LOWER = listOf(
    STABILITY_MIN, STABILITY_MIN, STABILITY_MIN, STABILITY_MIN, 1.0, 0.001, 0.001, 0.001, 0.0, 0.0, 0.001,
    0.001, 0.001, 0.001, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.1,
)
private val UPPER = listOf(
    100.0, 100.0, 100.0, 100.0, 10.0, 4.0, 4.0, 0.75, 4.5, 0.8, 3.5,
    5.0, 0.25, 0.9, 4.0, 1.0, 6.0, 2.0, 2.0, 0.8, 0.8,
)

data class FsrsConfig(
    val parameters: List<Double>,
    val desiredRetention: Double,
    val learningSteps: List<Duration>,
    val relearningSteps: List<Duration>,
    val maximumInterval: Int,
    val fuzz: Boolean,
) {
    init {
        require(parameters.size == LOWER.size) { "FSRS-6 tem ${LOWER.size} parâmetros, vieram ${parameters.size}" }
        parameters.forEachIndexed { i, w ->
            require(w in LOWER[i]..UPPER[i]) { "parâmetro $i = $w fora de ${LOWER[i]}..${UPPER[i]}" }
        }
        require(desiredRetention > 0 && desiredRetention < 1) { "retenção desejada precisa estar entre 0 e 1" }
        require(maximumInterval >= 1) { "intervalo máximo precisa ser de pelo menos 1 dia" }
        require((learningSteps + relearningSteps).all { !it.isNegative && !it.isZero }) { "passo precisa ser positivo" }
    }

    companion object {
        /** Os padrões da referência (py-fsrs 6.3.4). */
        val DEFAULT = FsrsConfig(
            parameters = listOf(
                0.212, 1.2931, 2.3065, 8.2956, 6.4133, 0.8334, 3.0194, 0.001, 1.8722, 0.1666, 0.796,
                1.4835, 0.0614, 0.2629, 1.6483, 0.6014, 1.8729, 0.5425, 0.0912, 0.0658, 0.1542,
            ),
            desiredRetention = 0.9,
            learningSteps = listOf(Duration.ofMinutes(1), Duration.ofMinutes(10)),
            relearningSteps = listOf(Duration.ofMinutes(10)),
            maximumInterval = 36_500,
            fuzz = true,
        )
    }
}

/**
 * FSRS-6, portado da implementação de referência em Python (py-fsrs 6.3.4, MIT) linha a linha.
 * `FsrsReferenceTest` compara com milhares de revisões geradas pela própria referência.
 *
 * Sem Spring, sem banco, sem relógio e sem sorteio: o mesmo estado, a mesma resposta, o mesmo instante
 * e o mesmo [draw] dão sempre o mesmo resultado, em qualquer máquina. Por isso as contas usam
 * `StrictMath`, e o estado atual pode ser recalculado a partir do histórico.
 */
class Fsrs(val config: FsrsConfig) {
    private val w = config.parameters
    private val decay = -w[20]
    private val factor = StrictMath.pow(0.9, 1 / decay) - 1

    /**
     * @param draw número em [0, 1) que espalha os intervalos longos (fuzz), para os cartões de um mesmo
     * dia não voltarem todos juntos. Na referência ele é sorteado; aqui quem chama decide.
     */
    fun review(memory: Memory, rating: Rating, at: Instant, draw: Double): Memory {
        require(draw >= 0.0 && draw < 1.0) { "draw fora de [0, 1)" }
        val daysSince = memory.lastReview?.let { Duration.between(it, at).toDays() }
        val sameDay = daysSince != null && daysSince < 1
        var phase = memory.phase
        var step = memory.step
        var stability: Double
        var difficulty: Double
        val interval: Duration

        when (memory.phase) {
            Phase.APRENDENDO -> {
                val s = memory.stability
                val d = memory.difficulty
                if (s == null || d == null) {
                    stability = initialStability(rating)
                    difficulty = clampDifficulty(initialDifficulty(rating))
                } else if (sameDay) {
                    stability = shortTermStability(s, rating)
                    difficulty = nextDifficulty(d, rating)
                } else {
                    stability = nextStability(d, s, retrievability(memory, at), rating)
                    difficulty = nextDifficulty(d, rating)
                }
                val next = steps(config.learningSteps, step!!, rating)
                step = next?.second
                if (next == null) phase = Phase.REVISAO
                interval = next?.first ?: days(stability)
            }

            Phase.REVISAO -> {
                val s = memory.stability!!
                val d = memory.difficulty!!
                stability =
                    if (sameDay) {
                        shortTermStability(
                            s,
                            rating,
                        )
                    } else {
                        nextStability(d, s, retrievability(memory, at), rating)
                    }
                difficulty = nextDifficulty(d, rating)
                interval = if (rating == Rating.ERREI && config.relearningSteps.isNotEmpty()) {
                    phase = Phase.REAPRENDENDO
                    step = 0
                    config.relearningSteps[0]
                } else {
                    days(stability)
                }
            }

            Phase.REAPRENDENDO -> {
                val s = memory.stability!!
                val d = memory.difficulty!!
                stability =
                    if (sameDay) {
                        shortTermStability(
                            s,
                            rating,
                        )
                    } else {
                        nextStability(d, s, retrievability(memory, at), rating)
                    }
                difficulty = nextDifficulty(d, rating)
                val next = steps(config.relearningSteps, step!!, rating)
                step = next?.second
                if (next == null) phase = Phase.REVISAO
                interval = next?.first ?: days(stability)
            }
        }

        val finalInterval = if (config.fuzz && phase == Phase.REVISAO) fuzzed(interval, draw) else interval
        return Memory(phase, step, stability, difficulty, at.plus(finalInterval), at)
    }

    /** Chance prevista de lembrar no instante [at]. Conta dias inteiros, como a referência. */
    fun retrievability(memory: Memory, at: Instant): Double {
        val last = memory.lastReview ?: return 0.0
        val s = memory.stability ?: return 0.0
        val elapsed = max(0L, Math.floorDiv(Duration.between(last, at).toMillis(), DAY_MS))
        return StrictMath.pow(1 + factor * elapsed / s, decay)
    }

    /**
     * Passos curtos (aprender e reaprender): devolve o intervalo e o novo passo. Nulo quando o cartão sai
     * dos passos e passa a ser contado em dias. Dentro dos passos a fase não muda.
     */
    private fun steps(list: List<Duration>, step: Int, rating: Rating): Pair<Duration, Int>? {
        // Inclui o cartão agendado antes com mais passos do que a configuração atual tem.
        if (list.isEmpty() || (step >= list.size && rating != Rating.ERREI)) return null
        return when (rating) {
            Rating.ERREI -> list[0] to 0

            Rating.DIFICIL -> when {
                step == 0 && list.size == 1 -> Duration.ofNanos(list[0].toNanos() * 3 / 2)
                step == 0 -> Duration.ofNanos((list[0].toNanos() + list[1].toNanos()) / 2)
                else -> list[step]
            } to step

            Rating.BOM -> if (step + 1 == list.size) null else list[step + 1] to step + 1

            Rating.FACIL -> null
        }
    }

    private fun days(stability: Double): Duration = Duration.ofDays(nextInterval(stability).toLong())

    internal fun nextInterval(stability: Double): Int {
        val raw = stability / factor * (StrictMath.pow(config.desiredRetention, 1 / decay) - 1)
        // `round` do Python arredonda o meio para o par; `Math.rint` faz o mesmo.
        return min(max(Math.rint(raw).toInt(), 1), config.maximumInterval)
    }

    internal fun fuzzed(interval: Duration, draw: Double): Duration {
        val days = interval.toDays().toInt()
        if (days < 2.5) return interval
        var delta = 1.0
        for ((start, end, f) in FUZZ_RANGES) delta += f * max(min(days.toDouble(), end) - start, 0.0)
        var low = Math.rint(days - delta).toInt()
        var high = Math.rint(days + delta).toInt()
        low = max(2, low)
        high = min(high, config.maximumInterval)
        low = min(low, high)
        val picked = min(floor(draw * (high - low + 1) + low).toInt(), config.maximumInterval)
        return Duration.ofDays(picked.toLong())
    }

    private fun initialStability(rating: Rating) = max(w[rating.value - 1], STABILITY_MIN)

    private fun initialDifficulty(rating: Rating) = w[4] - StrictMath.pow(Math.E, w[5] * (rating.value - 1)) + 1

    private fun clampDifficulty(d: Double) = min(max(d, 1.0), 10.0)

    private fun shortTermStability(s: Double, rating: Rating): Double {
        var increase = StrictMath.pow(Math.E, w[17] * (rating.value - 3 + w[18])) * StrictMath.pow(s, -w[19])
        if (rating != Rating.ERREI) increase = max(increase, 1.0)
        return max(s * increase, STABILITY_MIN)
    }

    private fun nextDifficulty(d: Double, rating: Rating): Double {
        // Reversão à média em direção à dificuldade inicial de "Fácil", sem corte: assim faz a referência.
        val target = initialDifficulty(Rating.FACIL)
        val delta = -(w[6] * (rating.value - 3))
        val damped = d + (10.0 - d) * delta / 9.0
        return clampDifficulty(w[7] * target + (1 - w[7]) * damped)
    }

    private fun nextStability(d: Double, s: Double, r: Double, rating: Rating): Double {
        val next = if (rating == Rating.ERREI) {
            val longTerm = w[11] * StrictMath.pow(d, -w[12]) * (StrictMath.pow(s + 1, w[13]) - 1) *
                StrictMath.pow(Math.E, (1 - r) * w[14])
            val shortTerm = s / StrictMath.pow(Math.E, w[17] * w[18])
            min(longTerm, shortTerm)
        } else {
            val hard = if (rating == Rating.DIFICIL) w[15] else 1.0
            val easy = if (rating == Rating.FACIL) w[16] else 1.0
            s * (
                1 + StrictMath.pow(Math.E, w[8]) * (11 - d) * StrictMath.pow(s, -w[9]) *
                    (StrictMath.pow(Math.E, (1 - r) * w[10]) - 1) * hard * easy
                )
        }
        return max(next, STABILITY_MIN)
    }

    private companion object {
        const val DAY_MS = 86_400_000L
        val FUZZ_RANGES = listOf(
            Triple(2.5, 7.0, 0.15),
            Triple(7.0, 20.0, 0.1),
            Triple(20.0, Double.POSITIVE_INFINITY, 0.05),
        )
    }
}
