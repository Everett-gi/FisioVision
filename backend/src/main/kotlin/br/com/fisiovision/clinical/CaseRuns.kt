package br.com.fisiovision.clinical

import br.com.fisiovision.content.CaseBody
import br.com.fisiovision.content.CaseFact
import br.com.fisiovision.content.CaseOrigin
import br.com.fisiovision.content.CaseStage
import br.com.fisiovision.content.CaseStep
import br.com.fisiovision.content.ChoiceRating
import br.com.fisiovision.content.CitedText
import br.com.fisiovision.content.ClinicalExtras
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.EducationalNotice
import br.com.fisiovision.content.PublishedClinical
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.ReviewSeal
import br.com.fisiovision.platform.persistence.schema.tables.records.CaseAnswerRecord
import br.com.fisiovision.platform.persistence.schema.tables.records.CaseRunRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.CASE_ANSWER
import br.com.fisiovision.platform.persistence.schema.tables.references.CASE_RUN
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock
import java.time.Instant
import kotlin.random.Random

data class CaseSummary(
    val id: String,
    val title: String,
    val summary: String?,
    val regionId: String?,
    val origin: CaseOrigin,
    val steps: Int,
    val decisions: Int,
    /** Percurso desta pessoa que ficou pela metade. */
    val openRunId: String?,
    val finishedRuns: Int,
)

/** Quantas das escolhas da pessoa foram de cada tipo. Não é nota: a mesma decisão pode ter mais de uma escolha. */
data class ChoiceTally(val adequate: Int, val partial: Int, val inadequate: Int)

data class RunSummary(
    val id: String,
    val number: Int,
    val startedAt: String,
    val finishedAt: String?,
    val tally: ChoiceTally,
)

data class CaseIntro(
    val id: String,
    val notice: String,
    val number: Int,
    val title: String,
    val summary: String?,
    val objective: String?,
    val regionId: String?,
    val origin: CaseOrigin,
    val originRefs: List<QuestionRef>,
    val steps: Int,
    val decisions: Int,
    val review: ReviewSeal,
    val publishedAt: String,
    val runs: List<RunSummary>,
)

data class RunOption(val key: String, val text: String)

/** Só existe depois de a pessoa decidir. Nunca antes. */
data class RunOptionFeedback(
    val key: String,
    val rating: ChoiceRating,
    val feedback: String,
    val consequence: String?,
    val refs: List<QuestionRef>,
)

data class RunDecision(
    val question: String,
    val multiple: Boolean,
    val options: List<RunOption>,
    val chosen: List<String>,
    val feedback: List<RunOptionFeedback>,
)

data class RunStep(
    val id: String,
    val position: Int,
    val stage: CaseStage,
    val title: String?,
    val facts: List<CaseFact>,
    val conceptIds: List<String>,
    val decision: RunDecision?,
    val answeredAt: String?,
)

/** O caso até onde a pessoa chegou: as etapas vencidas e a atual. O que vem depois não sai do servidor. */
data class RunView(
    val id: String,
    val caseId: String,
    val notice: String,
    val number: Int,
    val title: String,
    val origin: CaseOrigin,
    val originRefs: List<QuestionRef>,
    val startedAt: String,
    val finishedAt: String?,
    val totalSteps: Int,
    val steps: List<RunStep>,
    val tally: ChoiceTally,
    val review: ReviewSeal,
    /** Vazio até terminar. */
    val closing: List<CitedText>,
    /** Estruturas das etapas visíveis; questões, mapas e protocolos ligados só depois de terminar. */
    val extras: ClinicalExtras,
)

/**
 * Percurso num caso clínico. Começar prende a versão; cada etapa vencida libera a seguinte; a resposta fica
 * como foi dada, e o feedback só aparece depois dela. Tudo por dono: ninguém lê percurso alheio.
 */
@Service
@Transactional
class CaseRunService(
    private val db: DSLContext,
    private val shelf: ClinicalShelf,
    private val json: JsonMapper,
    private val clock: Clock,
) {
    private val run = CASE_RUN
    private val answer = CASE_ANSWER

    @Transactional(readOnly = true)
    fun list(userId: String): List<CaseSummary> {
        val runs = db.selectFrom(run).where(run.USER_ID.eq(userId)).orderBy(run.STARTED_AT.desc()).fetch()
            .groupBy { it.itemId }
        return shelf.published(ClinicalKind.CASO).map { item ->
            val body = item.case!!
            val mine = runs[item.id].orEmpty()
            CaseSummary(
                item.id, item.title, item.summary, item.regionId, body.origin!!, body.steps.size,
                body.steps.count { it.decision != null },
                mine.firstOrNull { it.finishedAt == null }?.id,
                mine.count { it.finishedAt != null },
            )
        }
    }

    @Transactional(readOnly = true)
    fun intro(userId: String, caseId: String): CaseIntro {
        val item = published(caseId)
        val body = item.case!!
        val runs = db.selectFrom(run).where(run.USER_ID.eq(userId), run.ITEM_ID.eq(caseId))
            .orderBy(run.STARTED_AT.desc()).limit(MAX_HISTORY).fetch()
        return CaseIntro(
            id = item.id,
            notice = EducationalNotice.of(ClinicalKind.CASO),
            number = item.number,
            title = item.title,
            summary = item.summary,
            objective = item.objective,
            regionId = item.regionId,
            origin = body.origin!!,
            originRefs = body.originRefs,
            steps = body.steps.size,
            decisions = body.steps.count { it.decision != null },
            review = item.review,
            publishedAt = item.publishedAt,
            runs = runs.map {
                RunSummary(it.id, it.number, it.startedAt, it.finishedAt, tally(version(it).case!!, answers(it.id)))
            },
        )
    }

    /** O identificador vem do navegador: repetir o início devolve o mesmo percurso. */
    fun start(userId: String, caseId: String, id: String): RunView {
        db.selectFrom(run).where(run.ID.eq(id)).fetchOne()?.let {
            if (it.userId != userId || it.itemId != caseId) {
                throw conflict("PERCURSO_EXISTE", "Este identificador de percurso já foi usado.")
            }
            return render(it)
        }
        val item = published(caseId)
        db.insertInto(run).set(run.ID, id).set(run.USER_ID, userId).set(run.ITEM_ID, item.id)
            .set(run.NUMBER, item.number).set(run.STARTED_AT, now()).execute()
        return render(own(userId, id))
    }

    @Transactional(readOnly = true)
    fun view(userId: String, id: String): RunView = render(own(userId, id))

    /** Vence a etapa atual. Etapa sem decisão recebe a lista vazia. Reenviar a mesma resposta não muda nada. */
    fun answer(userId: String, id: String, stepId: String, choices: List<String>): RunView =
        answer(userId, id, stepId, choices, clock.instant())

    /** Com a hora em que a decisão foi tomada: quem estava sem internet só a envia depois. */
    fun answer(userId: String, id: String, stepId: String, choices: List<String>, at: Instant): RunView {
        val current = own(userId, id)
        val body = version(current).case!!
        val answers = answers(id)
        val step = body.steps.firstOrNull { it.id == stepId }
            ?: throw NotFoundException("ETAPA_NAO_ENCONTRADA", "Este caso não tem essa etapa.")
        val chosen = choices.distinct().sorted()
        answers[stepId]?.let {
            if (choicesOf(it) == chosen) return render(current)
            throw conflict("JA_RESPONDIDA", "A decisão fica registrada quando você confirma.")
        }
        if (body.steps.first { it.id !in answers }.id != stepId) {
            throw RuleException("ETAPA_FORA_DE_ORDEM", "Termine a etapa atual antes de seguir.")
        }
        checkChoices(step, chosen)
        db.insertInto(answer).set(answer.RUN_ID, id).set(answer.STEP_ID, stepId)
            .set(answer.CHOICES, json.writeValueAsString(chosen)).set(answer.ANSWERED_AT, at.toDb()).execute()
        if (body.steps.last().id == stepId) {
            db.update(run).set(run.FINISHED_AT, at.toDb()).where(run.ID.eq(id), run.FINISHED_AT.isNull).execute()
        }
        return render(own(userId, id))
    }

    private fun checkChoices(step: CaseStep, chosen: List<String>) {
        val decision = step.decision
        val valid = when {
            decision == null -> chosen.isEmpty()
            chosen.isEmpty() -> throw RuleException("ESCOLHA_VAZIA", "Escolha uma opção antes de confirmar.")
            !decision.multiple && chosen.size > 1 -> false
            else -> decision.options.map { it.key }.containsAll(chosen)
        }
        if (!valid) throw RuleException("ESCOLHA_INVALIDA", "Esta escolha não serve para esta etapa.")
    }

    private fun render(record: CaseRunRecord): RunView {
        val item = version(record)
        val body = item.case!!
        val answers = answers(record.id)
        val finished = record.finishedAt != null
        val visible = body.steps.take(answers.size + 1)
        val shown = item.copy(
            case = body.copy(steps = visible),
            links = if (finished) item.links else item.links.copy(emptyList(), emptyList(), emptyList()),
        )
        return RunView(
            id = record.id,
            caseId = record.itemId,
            notice = EducationalNotice.of(ClinicalKind.CASO),
            number = record.number,
            title = item.title,
            origin = body.origin!!,
            originRefs = body.originRefs,
            startedAt = record.startedAt,
            finishedAt = record.finishedAt,
            totalSteps = body.steps.size,
            steps = visible.mapIndexed { i, step -> step(record.id, i + 1, step, answers[step.id]) },
            tally = tally(body, answers),
            review = item.review,
            closing = if (finished) body.closing else emptyList(),
            extras = shelf.extras(shown),
        )
    }

    private fun step(runId: String, position: Int, step: CaseStep, given: CaseAnswerRecord?) = RunStep(
        id = step.id,
        position = position,
        stage = step.stage,
        title = step.title.ifEmpty { null },
        facts = step.facts,
        conceptIds = step.conceptIds,
        decision = step.decision?.let { decision ->
            // Ordem própria de cada percurso, sempre a mesma nele: a posição não entrega a resposta.
            val order = decision.options.shuffled(Random("$runId/${step.id}".hashCode()))
            RunDecision(
                question = decision.question,
                multiple = decision.multiple,
                options = order.map { RunOption(it.key, it.text) },
                chosen = given?.let(::choicesOf).orEmpty(),
                feedback = if (given == null) {
                    emptyList()
                } else {
                    order.map { RunOptionFeedback(it.key, it.rating!!, it.feedback, it.consequence, it.refs) }
                },
            )
        },
        answeredAt = given?.answeredAt,
    )

    private fun tally(body: CaseBody, answers: Map<String, CaseAnswerRecord>): ChoiceTally {
        val ratings = body.steps.flatMap { step ->
            val chosen = answers[step.id]?.let(::choicesOf).orEmpty()
            step.decision?.options.orEmpty().filter { it.key in chosen }.map { it.rating }
        }
        return ChoiceTally(
            ratings.count { it == ChoiceRating.ADEQUADA },
            ratings.count { it == ChoiceRating.PARCIAL },
            ratings.count { it == ChoiceRating.INADEQUADA },
        )
    }

    private fun answers(runId: String): Map<String, CaseAnswerRecord> =
        db.selectFrom(answer).where(answer.RUN_ID.eq(runId)).fetch().associateBy { it.stepId }

    private fun choicesOf(record: CaseAnswerRecord): List<String> = json.readValue(record.choices)

    private fun published(caseId: String): PublishedClinical = shelf.published(ClinicalKind.CASO, caseId)
        ?: throw NotFoundException("CASO_NAO_ENCONTRADO", "Este caso não está no ar.")

    private fun version(record: CaseRunRecord): PublishedClinical = shelf.version(record.itemId, record.number)!!

    private fun own(userId: String, id: String): CaseRunRecord =
        db.selectFrom(run).where(run.ID.eq(id), run.USER_ID.eq(userId)).fetchOne()
            ?: throw NotFoundException("PERCURSO_NAO_ENCONTRADO", "Este percurso não existe.")

    private fun conflict(code: String, message: String) = ApiException(HttpStatus.CONFLICT, code, message)

    private fun now() = clock.instant().toDb()

    private companion object {
        const val MAX_HISTORY = 20
    }
}
