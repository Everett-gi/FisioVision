package br.com.fisiovision.clinical

import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.persistence.schema.tables.references.CASE_ANSWER
import br.com.fisiovision.platform.persistence.schema.tables.references.CASE_RUN
import br.com.fisiovision.platform.persistence.schema.tables.references.PROTOCOL_PROGRESS
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** Percursos em casos e fases estudadas entram na exportação da LGPD e saem junto com a conta (cascata). */
@Component
class ClinicalPersonalData(private val db: DSLContext) : PersonalData {
    override val tables = setOf("case_run", "case_answer", "protocol_progress")

    @Transactional(readOnly = true)
    override fun export(userId: String): Map<String, Any?> = mapOf(
        "casosClinicos" to db.select(
            CASE_RUN.ID,
            CASE_RUN.ITEM_ID,
            CASE_RUN.NUMBER,
            CASE_RUN.STARTED_AT,
            CASE_RUN.FINISHED_AT,
        ).from(CASE_RUN).where(CASE_RUN.USER_ID.eq(userId)).orderBy(CASE_RUN.STARTED_AT).fetchMaps().map { run ->
            run + (
                "respostas" to db.select(CASE_ANSWER.STEP_ID, CASE_ANSWER.CHOICES, CASE_ANSWER.ANSWERED_AT)
                    .from(CASE_ANSWER).where(CASE_ANSWER.RUN_ID.eq(run["id"] as String))
                    .orderBy(CASE_ANSWER.ANSWERED_AT).fetchMaps()
                )
        },
        "protocolos" to db.select(
            PROTOCOL_PROGRESS.ITEM_ID,
            PROTOCOL_PROGRESS.PHASE_ID,
            PROTOCOL_PROGRESS.NUMBER,
            PROTOCOL_PROGRESS.STUDIED_AT,
        ).from(PROTOCOL_PROGRESS).where(PROTOCOL_PROGRESS.USER_ID.eq(userId)).orderBy(PROTOCOL_PROGRESS.STUDIED_AT)
            .fetchMaps(),
    )
}
