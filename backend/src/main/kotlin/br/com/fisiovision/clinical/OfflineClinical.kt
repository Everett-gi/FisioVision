package br.com.fisiovision.clinical

import br.com.fisiovision.content.ClinicalExtras
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.PublishedClinical
import br.com.fisiovision.platform.persistence.schema.tables.references.CASE_ANSWER
import br.com.fisiovision.platform.persistence.schema.tables.references.CASE_RUN
import br.com.fisiovision.platform.persistence.schema.tables.references.PROTOCOL_PROGRESS
import br.com.fisiovision.platform.toDb
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Instant

data class StepLine(val stepId: String, val choices: List<String>, val answeredAt: String)

data class RunCopy(
    val id: String,
    val caseId: String,
    val number: Int,
    val startedAt: String,
    val finishedAt: String?,
    val answers: List<StepLine>,
)

data class PhaseLine(val protocolId: String, val phaseId: String, val number: Int, val studiedAt: String)

/** Versão de um caso que saiu do ar, mas que um percurso ainda usa. */
data class OldCase(val item: PublishedClinical, val extras: ClinicalExtras)

data class ClinicalSnapshot(val runs: List<RunCopy>, val phases: List<PhaseLine>, val versions: List<OldCase>)

data class LateStep(val stepId: String, val choices: List<String>, val answeredAt: Instant)

data class LateRun(
    val id: String,
    val caseId: String,
    val number: Int,
    val startedAt: Instant,
    val answers: List<LateStep>,
)

enum class LateResult { GRAVADO, REPETIDO, SUPERADO, RECUSADO }

/** Percursos em casos e fases de protocolo indo para o aparelho e voltando (ADR-0021). */
@Service
@Transactional
class OfflineClinical(
    private val db: DSLContext,
    private val shelf: ClinicalShelf,
    private val runs: CaseRunService,
    private val json: JsonMapper,
) {
    private val run = CASE_RUN
    private val answer = CASE_ANSWER
    private val phase = PROTOCOL_PROGRESS

    @Transactional(readOnly = true)
    fun snapshot(userId: String): ClinicalSnapshot {
        val rows = db.selectFrom(run).where(run.USER_ID.eq(userId)).orderBy(run.STARTED_AT.desc()).limit(MAX_RUNS)
            .fetch()
        val answers = db.selectFrom(answer).where(answer.RUN_ID.`in`(rows.map { it.id }))
            .orderBy(answer.ANSWERED_AT).fetch().groupBy { it.runId }
        val onAir = shelf.published(ClinicalKind.CASO).map { it.id to it.number }.toSet()
        return ClinicalSnapshot(
            runs = rows.map { row ->
                RunCopy(
                    row.id,
                    row.itemId,
                    row.number,
                    row.startedAt,
                    row.finishedAt,
                    answers[row.id].orEmpty().map { StepLine(it.stepId, json.readValue(it.choices), it.answeredAt) },
                )
            },
            phases = db.selectFrom(phase).where(phase.USER_ID.eq(userId)).fetch {
                PhaseLine(it.itemId, it.phaseId, it.number, it.studiedAt)
            },
            versions = (rows.map { it.itemId to it.number }.toSet() - onAir)
                .mapNotNull { (id, number) -> shelf.version(id, number) }.map { OldCase(it, shelf.extras(it)) },
        )
    }

    /** Refaz o percurso etapa por etapa, com as mesmas regras de quem está com internet. */
    fun merge(userId: String, late: LateRun): LateResult {
        val known = db.selectFrom(run).where(run.ID.eq(late.id)).fetchOne()
        if (known != null && (known.userId != userId || known.itemId != late.caseId)) return LateResult.RECUSADO
        if (known?.finishedAt != null) return LateResult.REPETIDO
        if (known == null) {
            val item = shelf.version(late.caseId, late.number)?.takeIf { it.kind == ClinicalKind.CASO }
                ?: return LateResult.RECUSADO
            db.insertInto(run).set(run.ID, late.id).set(run.USER_ID, userId).set(run.ITEM_ID, item.id)
                .set(run.NUMBER, item.number).set(run.STARTED_AT, late.startedAt.toDb()).execute()
        }
        val done = db.select(answer.STEP_ID).from(answer).where(answer.RUN_ID.eq(late.id)).fetchSet(answer.STEP_ID)
        late.answers.filter { it.stepId !in done }.forEach {
            runs.answer(userId, late.id, it.stepId, it.choices, it.answeredAt)
        }
        return LateResult.GRAVADO
    }

    /** Vale a última marca. Desmarcar não deixa rastro, então só a marca feita depois desta a segura. */
    fun mark(userId: String, protocolId: String, phaseId: String, studied: Boolean, at: Instant): LateResult {
        val item = shelf.published(ClinicalKind.PROTOCOLO, protocolId) ?: return LateResult.SUPERADO
        if (item.protocol!!.phases.none { it.id == phaseId }) return LateResult.SUPERADO
        val mine = phase.USER_ID.eq(userId).and(phase.ITEM_ID.eq(protocolId)).and(phase.PHASE_ID.eq(phaseId))
        val known = db.selectFrom(phase).where(mine).fetchOne()
        if (known != null && known.studiedAt >= at.toDb()) return LateResult.SUPERADO
        db.deleteFrom(phase).where(mine).execute()
        if (studied) {
            db.insertInto(phase).set(phase.USER_ID, userId).set(phase.ITEM_ID, protocolId).set(phase.PHASE_ID, phaseId)
                .set(phase.NUMBER, item.number).set(phase.STUDIED_AT, at.toDb()).execute()
        }
        return LateResult.GRAVADO
    }

    private companion object {
        const val MAX_RUNS = 200
    }
}
