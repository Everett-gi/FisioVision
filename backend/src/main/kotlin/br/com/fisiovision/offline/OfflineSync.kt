package br.com.fisiovision.offline

import br.com.fisiovision.assessment.AssessmentSnapshot
import br.com.fisiovision.assessment.AttemptMode
import br.com.fisiovision.assessment.LateAttempt
import br.com.fisiovision.assessment.OfflineAttempts
import br.com.fisiovision.assessment.Response
import br.com.fisiovision.clinical.ClinicalSnapshot
import br.com.fisiovision.clinical.LateRun
import br.com.fisiovision.clinical.LateStep
import br.com.fisiovision.clinical.OfflineClinical
import br.com.fisiovision.content.QuestionFilter
import br.com.fisiovision.content.Shelf
import br.com.fisiovision.library.MarkInput
import br.com.fisiovision.library.MarkRequest
import br.com.fisiovision.library.MarkService
import br.com.fisiovision.library.MarkView
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.study.Answer
import br.com.fisiovision.study.LateAnswer
import br.com.fisiovision.study.StudyService
import br.com.fisiovision.study.StudySettings
import br.com.fisiovision.study.StudySnapshot
import br.com.fisiovision.study.StudySnapshots
import br.com.fisiovision.study.fsrs.Rating
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.slf4j.LoggerFactory
import org.springframework.dao.DataIntegrityViolationException
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.time.Instant
import br.com.fisiovision.assessment.LateAnswer as LateQuizAnswer
import br.com.fisiovision.assessment.LateResult as AttemptResult
import br.com.fisiovision.clinical.LateResult as ClinicalResult

private const val ID = "^[A-Za-z0-9-]{8,64}$"
private const val KEY = 200

/** O que é desta pessoa, para o aparelho dela continuar de onde ela parou. */
data class ProgressCopy(
    /** Hora do servidor: o aparelho descobre por aqui se o relógio dele está certo. */
    val now: String,
    val study: StudySnapshot,
    val assessment: AssessmentSnapshot,
    val clinical: ClinicalSnapshot,
    val marks: List<MarkView>,
)

data class LateReviewRequest(
    @field:Pattern(regexp = ID) val id: String,
    @field:Size(max = 64) val cardId: String,
    @field:Pattern(regexp = ID) val sessionId: String,
    @field:Min(1) val contentRevision: Int,
    val rating: Rating,
    @field:Min(0) val durationMs: Long?,
    val at: Instant,
)

data class LateAnswerRequest(
    @field:Size(max = KEY) val questionId: String,
    @field:Min(1) val number: Int,
    @field:Size(max = 20) val choices: List<
        @Size(max = KEY)
        String,
        > = emptyList(),
    @field:Size(max = 20) val rights: List<
        @Size(max = KEY)
        String,
        > = emptyList(),
    val response: Response?,
    val answeredAt: Instant?,
)

data class LateAttemptRequest(
    @field:Pattern(regexp = ID) val id: String,
    @field:Size(max = KEY) val title: String,
    val mode: AttemptMode,
    @field:Size(max = 64) val quizId: String?,
    val filters: QuestionFilter?,
    @field:Min(1) @field:Max(600) val timeLimitMin: Int?,
    val startedAt: Instant,
    val finishedAt: Instant?,
    @field:Valid @field:Size(min = 1, max = 300) val questions: List<LateAnswerRequest>,
)

data class LateStepRequest(
    @field:Size(max = KEY) val stepId: String,
    @field:Size(max = 20) val choices: List<
        @Size(max = KEY)
        String,
        >,
    val answeredAt: Instant,
)

data class LateRunRequest(
    @field:Pattern(regexp = ID) val id: String,
    @field:Size(max = KEY) val caseId: String,
    @field:Min(1) val number: Int,
    val startedAt: Instant,
    @field:Valid @field:Size(max = 60) val answers: List<LateStepRequest>,
)

data class LatePhaseRequest(
    @field:Size(max = KEY) val protocolId: String,
    @field:Size(max = KEY) val phaseId: String,
    val studied: Boolean,
    val at: Instant,
)

data class LateMarkRequest(
    @field:Pattern(regexp = ID) val id: String,
    @field:Size(max = KEY) val sourceId: String,
    /** Nula apaga a marcação. */
    @field:Valid val mark: MarkRequest?,
)

data class LateSettingsRequest(
    @field:Min(0) @field:Max(200) val newPerDay: Int,
    @field:Min(10) @field:Max(2000) val reviewsPerDay: Int,
)

/** O que a pessoa fez sem internet. O dono de tudo é quem está logado: nenhum campo diz de quem é. */
data class SyncRequest(
    /** Hora do aparelho agora. A diferença para a hora do servidor acerta todas as outras. */
    val sentAt: Instant,
    @field:Valid @field:Size(max = 300) val reviews: List<LateReviewRequest> = emptyList(),
    @field:Valid @field:Size(max = 20) val attempts: List<LateAttemptRequest> = emptyList(),
    @field:Valid @field:Size(max = 20) val runs: List<LateRunRequest> = emptyList(),
    @field:Valid @field:Size(max = 100) val phases: List<LatePhaseRequest> = emptyList(),
    @field:Valid @field:Size(max = 100) val marks: List<LateMarkRequest> = emptyList(),
    @field:Valid val settings: LateSettingsRequest? = null,
)

/**
 * GRAVADO e REPETIDO: está no servidor. SUPERADO: algo mais novo já valia. RECUSADO: não serve e não vai servir.
 * Em todos os casos o aparelho pode esquecer o item; só erro do pedido inteiro pede para tentar de novo.
 */
enum class SyncStatus { GRAVADO, REPETIDO, SUPERADO, RECUSADO }

data class SyncItem(val id: String, val status: SyncStatus)

data class SyncAnswer(
    val reviews: List<SyncItem>,
    val attempts: List<SyncItem>,
    val runs: List<SyncItem>,
    val phases: List<SyncItem>,
    val marks: List<SyncItem>,
    val settings: SyncStatus?,
)

@Service
class OfflineSync(
    private val snapshots: StudySnapshots,
    private val study: StudyService,
    private val attempts: OfflineAttempts,
    private val clinical: OfflineClinical,
    private val marks: MarkService,
    private val shelf: Shelf,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)

    fun progress(userId: String) = ProgressCopy(
        now = clock.instant().toDb(),
        study = snapshots.of(userId),
        assessment = attempts.snapshot(userId),
        clinical = clinical.snapshot(userId),
        marks = marks.search(userId, null, null),
    )

    /** Cada item é gravado sozinho: um que não serve não derruba os outros. */
    fun receive(userId: String, owner: Boolean, sent: SyncRequest): SyncAnswer {
        val time = DeviceTime(sent.sentAt, clock.instant())
        return SyncAnswer(
            reviews = sent.reviews.sortedBy { it.at }.map { item(it.id) { review(userId, it, time) } },
            attempts = sent.attempts.map { item(it.id) { attempt(userId, it, time) } },
            runs = sent.runs.map { item(it.id) { run(userId, it, time) } },
            phases = sent.phases.map {
                item("${it.protocolId}/${it.phaseId}") {
                    clinical.mark(userId, it.protocolId, it.phaseId, it.studied, time.fix(it.at)).status()
                }
            },
            marks = sent.marks.map { item(it.id) { mark(userId, owner, it) } },
            settings = sent.settings?.let { limits ->
                item("limites") {
                    study.saveSettings(userId, StudySettings(limits.newPerDay, limits.reviewsPerDay))
                    SyncStatus.GRAVADO
                }.status
            },
        )
    }

    private fun item(id: String, save: () -> SyncStatus): SyncItem = try {
        SyncItem(id, save())
    } catch (e: ApiException) {
        SyncItem(id, SyncStatus.RECUSADO).also { log.info("Item sem internet recusado: {}", e.code) }
    } catch (e: DataIntegrityViolationException) {
        SyncItem(id, SyncStatus.RECUSADO).also { log.info("Item sem internet recusado pelo banco", e) }
    }

    private fun review(userId: String, r: LateReviewRequest, time: DeviceTime): SyncStatus {
        val answer = Answer(r.id, r.cardId, r.sessionId, r.rating, ordinal = 1, r.durationMs)
        return when (study.answerLate(userId, answer, r.contentRevision, time.fix(r.at))) {
            LateAnswer.GRAVADA -> SyncStatus.GRAVADO
            LateAnswer.REPETIDA -> SyncStatus.REPETIDO
            LateAnswer.SUPERADA, LateAnswer.FORA_DO_AR, LateAnswer.CARTAO_MUDOU -> SyncStatus.SUPERADO
            LateAnswer.RECUSADA -> SyncStatus.RECUSADO
        }
    }

    private fun attempt(userId: String, r: LateAttemptRequest, time: DeviceTime): SyncStatus {
        val late = LateAttempt(
            r.id, r.title, r.mode, r.quizId, r.filters?.takeIf(::short), r.timeLimitMin, time.fix(r.startedAt),
            r.finishedAt?.let(time::fix),
            r.questions.map {
                LateQuizAnswer(
                    it.questionId,
                    it.number,
                    it.choices,
                    it.rights,
                    it.response,
                    it.answeredAt?.let(time::fix),
                )
            },
        )
        return when (attempts.merge(userId, late)) {
            AttemptResult.GRAVADA -> SyncStatus.GRAVADO
            AttemptResult.REPETIDA -> SyncStatus.REPETIDO
            AttemptResult.RECUSADA -> SyncStatus.RECUSADO
        }
    }

    private fun run(userId: String, r: LateRunRequest, time: DeviceTime): SyncStatus {
        val steps = r.answers.map { LateStep(it.stepId, it.choices, time.fix(it.answeredAt)) }
        return clinical.merge(userId, LateRun(r.id, r.caseId, r.number, time.fix(r.startedAt), steps)).status()
    }

    private fun mark(userId: String, owner: Boolean, r: LateMarkRequest): SyncStatus {
        val mark = r.mark
        if (mark == null) {
            return if (marks.remove(userId, r.id)) SyncStatus.GRAVADO else SyncStatus.REPETIDO
        }
        val item = shelf.item(r.sourceId, owner) ?: return SyncStatus.RECUSADO
        marks.save(
            userId,
            r.id,
            item,
            MarkInput(
                mark.page, mark.kind, mark.color, mark.quote, mark.prefix, mark.suffix, mark.startOffset,
                mark.endOffset, mark.note,
            ),
        )
        return SyncStatus.GRAVADO
    }

    private fun short(filter: QuestionFilter) =
        listOfNotNull(filter.regionId, filter.topicId, filter.sourceId, filter.conceptId).all { it.length <= KEY }

    private fun ClinicalResult.status() = SyncStatus.valueOf(name)
}

/**
 * Relógio de celular pode estar adiantado ou atrasado, ou alguém pode tê-lo mexido. A diferença medida no envio acerta
 * as horas; nenhuma passa de agora, e nenhuma é mais velha que [OLDEST].
 */
internal class DeviceTime(sentAt: Instant, private val now: Instant) {
    // Diferença pequena é só a demora da rede: mexer nela trocaria a ordem de respostas quase juntas.
    private val drift = Duration.between(sentAt, now).let { if (it.abs() < TOLERANCE) Duration.ZERO else it }

    fun fix(at: Instant): Instant {
        // Data absurda não pode estourar a conta: primeiro cabe na janela, depois se acerta.
        val near = at.coerceIn(now.minus(LIMIT), now.plus(LIMIT))
        return near.plus(drift.coerceIn(LIMIT.negated(), LIMIT)).coerceIn(now.minus(OLDEST), now)
    }

    companion object {
        val TOLERANCE: Duration = Duration.ofSeconds(30)
        val OLDEST: Duration = Duration.ofDays(180)
        private val LIMIT: Duration = Duration.ofDays(36_500)
    }
}
