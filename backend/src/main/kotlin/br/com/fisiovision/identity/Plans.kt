package br.com.fisiovision.identity

import br.com.fisiovision.platform.persistence.schema.tables.references.USER_PLAN
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Instant

/**
 * Plano de estudo (ADR-0014). No grátis, a pessoa estuda a fila do dia. No pago, ela também pode adiantar o
 * estudo dos próximos dias. Todo o conteúdo é o mesmo nos dois.
 */
enum class StudyPlan { GRATUITO, PAGO }

/** `paidUntil` só existe no plano pago: depois dele, a conta volta ao grátis sozinha. */
data class PlanView(val plan: StudyPlan, val paidUntil: String?)

/** Plano de cada conta. Os outros módulos leem por aqui; quem muda é a administração. */
@Service
class Plans(private val db: DSLContext, private val clock: Clock) {
    @Transactional(readOnly = true)
    fun of(userId: String): PlanView {
        val row = db.fetchOne(USER_PLAN, USER_PLAN.USER_ID.eq(userId)) ?: return FREE
        // Venceu: volta ao grátis na hora, sem depender de tarefa agendada.
        if (!Instant.parse(row.paidUntil).isAfter(clock.instant())) return FREE
        return PlanView(StudyPlan.valueOf(row.plan), row.paidUntil)
    }

    fun isPaid(userId: String) = of(userId).plan == StudyPlan.PAGO

    companion object {
        val FREE = PlanView(StudyPlan.GRATUITO, null)
    }
}
