package br.com.fisiovision.identity.admin

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditEventView
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.identity.Plans
import br.com.fisiovision.identity.StudyPlan
import br.com.fisiovision.identity.account.AccountService
import br.com.fisiovision.identity.account.AccountStatus
import br.com.fisiovision.identity.account.Accounts
import br.com.fisiovision.identity.session.Sessions
import br.com.fisiovision.platform.persistence.schema.tables.references.ROLE
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ACCOUNT
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_PLAN
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ROLE
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.Clock
import java.time.Instant

data class RoleView(val id: String, val description: String)

data class UserRow(
    val id: String,
    val name: String,
    val email: String,
    val verified: Boolean,
    val status: AccountStatus,
    val createdAt: String,
    val roles: List<String>,
    val plan: StudyPlan,
)

/** `next` vai em `after` para buscar a página seguinte; nulo quando acabou. */
data class UserPage(val users: List<UserRow>, val next: String?)

data class AuditPage(val events: List<AuditEventView>, val next: Int?)

data class RolesRequest(val roles: Set<String>)

data class StatusRequest(val status: AccountStatus)

/** `paidUntil` é obrigatório no plano pago e precisa estar no futuro. */
data class PlanRequest(val plan: StudyPlan, val paidUntil: Instant?)

@Service
@Transactional
class UserAdmin(
    private val db: DSLContext,
    private val accounts: Accounts,
    private val service: AccountService,
    private val sessions: Sessions,
    private val audit: AuditLog,
    private val plans: Plans,
    private val clock: Clock,
) {
    @Transactional(readOnly = true)
    fun roles(): List<RoleView> = db.selectFrom(ROLE).orderBy(ROLE.ID).fetch { RoleView(it.id, it.description) }

    @Transactional(readOnly = true)
    fun page(search: String?, after: String?): UserPage {
        val u = USER_ACCOUNT
        val term = search?.trim()?.takeIf(String::isNotEmpty)
        val rows = db.selectFrom(u)
            .where(u.EMAIL.gt(after.orEmpty()))
            .apply { term?.let { and(u.EMAIL.containsIgnoreCase(it).or(u.DISPLAY_NAME.containsIgnoreCase(it))) } }
            .orderBy(u.EMAIL).limit(PAGE + 1).fetch()
        val shown = rows.take(PAGE)
        val roles = db.selectFrom(USER_ROLE).where(
            USER_ROLE.USER_ID.`in`(
                shown.map {
                    it.id
                },
            ),
        ).orderBy(USER_ROLE.ROLE_ID)
            .fetchGroups(USER_ROLE.USER_ID, USER_ROLE.ROLE_ID)
        return UserPage(
            shown.map {
                UserRow(
                    it.id,
                    it.displayName,
                    it.email,
                    it.emailVerifiedAt != null,
                    AccountStatus.valueOf(it.status!!),
                    it.createdAt,
                    roles[it.id].orEmpty().filterNotNull(),
                    plans.of(it.id).plan,
                )
            },
            shown.lastOrNull()?.email?.takeIf { rows.size > PAGE },
        )
    }

    fun setRoles(actorId: String, userId: String, wanted: Set<String>) {
        requireUser(userId)
        val unknown = wanted - roles().map { it.id }.toSet()
        if (unknown.isNotEmpty()) {
            throw RuleException(
                "PAPEL_INEXISTENTE",
                "Papel que não existe: ${unknown.joinToString()}",
            )
        }
        if ("ADMIN" !in wanted) service.requireAnotherAdmin(userId)
        val before = accounts.roles(userId)
        if (before == wanted) return
        accounts.setRoles(userId, wanted)
        sessions.reloadPermissions(userId)
        audit.record(
            AuditAction.PAPEIS_ALTERADOS,
            actorId,
            userId,
            detail = "${before.joinToString("+")} > ${wanted.sorted().joinToString("+")}",
        )
    }

    fun setStatus(actorId: String, userId: String, status: AccountStatus) {
        requireUser(userId)
        if (status == AccountStatus.BLOQUEADA) {
            if (actorId == userId) throw RuleException("PROPRIA_CONTA", "Você não pode bloquear a própria conta.")
            service.requireAnotherAdmin(userId)
            sessions.closeAll(userId)
        }
        accounts.setStatus(userId, status)
        val action = if (status == AccountStatus.BLOQUEADA) AuditAction.CONTA_BLOQUEADA else AuditAction.CONTA_REATIVADA
        audit.record(action, actorId, userId)
    }

    /** Enquanto não houver pagamento pelo app, o plano pago é dado aqui, com validade. */
    fun setPlan(actorId: String, userId: String, plan: StudyPlan, paidUntil: Instant?) {
        requireUser(userId)
        when (plan) {
            StudyPlan.GRATUITO -> db.deleteFrom(USER_PLAN).where(USER_PLAN.USER_ID.eq(userId)).execute()

            StudyPlan.PAGO -> {
                val until = paidUntil ?: throw RuleException("VALIDADE_FALTANDO", "Diga até quando vale o plano pago.")
                if (!until.isAfter(clock.instant())) {
                    throw RuleException("VALIDADE_PASSADA", "A validade do plano pago precisa estar no futuro.")
                }
                val now = clock.instant().toDb()
                db.insertInto(USER_PLAN).set(USER_PLAN.USER_ID, userId).set(USER_PLAN.PLAN, plan.name)
                    .set(USER_PLAN.PAID_UNTIL, until.toDb()).set(USER_PLAN.UPDATED_AT, now)
                    .set(USER_PLAN.UPDATED_BY, actorId)
                    .onConflict(USER_PLAN.USER_ID).doUpdate()
                    .set(USER_PLAN.PLAN, plan.name).set(USER_PLAN.PAID_UNTIL, until.toDb())
                    .set(USER_PLAN.UPDATED_AT, now).set(USER_PLAN.UPDATED_BY, actorId)
                    .execute()
            }
        }
        val detail = if (plan == StudyPlan.PAGO) "PAGO até ${paidUntil!!.toDb()}" else "GRATUITO"
        audit.record(AuditAction.PLANO_ALTERADO, actorId, userId, detail = detail)
    }

    private fun requireUser(id: String) {
        accounts.byId(id) ?: throw NotFoundException("CONTA_NAO_ENCONTRADA", "Esta conta não existe mais.")
    }

    private companion object {
        const val PAGE = 30
    }
}

@RestController
@RequestMapping("/api/v1/admin")
class AdminController(private val users: UserAdmin, private val audit: AuditLog) {
    @GetMapping("/roles")
    @PreAuthorize("hasAuthority('usuario:gerenciar')")
    fun roles(): List<RoleView> = users.roles()

    @GetMapping("/users")
    @PreAuthorize("hasAuthority('usuario:gerenciar')")
    fun users(@RequestParam search: String?, @RequestParam after: String?): UserPage = users.page(search, after)

    @PutMapping("/users/{id}/roles")
    @PreAuthorize("hasAuthority('usuario:gerenciar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setRoles(user: CurrentUser, @PathVariable id: String, @RequestBody body: RolesRequest) =
        users.setRoles(user.id, id, body.roles)

    @PutMapping("/users/{id}/status")
    @PreAuthorize("hasAuthority('usuario:gerenciar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setStatus(user: CurrentUser, @PathVariable id: String, @RequestBody body: StatusRequest) =
        users.setStatus(user.id, id, body.status)

    @PutMapping("/users/{id}/plan")
    @PreAuthorize("hasAuthority('usuario:gerenciar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun setPlan(user: CurrentUser, @PathVariable id: String, @RequestBody body: PlanRequest) =
        users.setPlan(user.id, id, body.plan, body.paidUntil)

    /** Consultar a trilha também fica na trilha. */
    @GetMapping("/audit")
    @PreAuthorize("hasAuthority('auditoria:ler')")
    fun audit(user: CurrentUser, @RequestParam before: Int?): AuditPage {
        if (before == null) audit.record(AuditAction.AUDITORIA_CONSULTADA, user.id)
        val events = audit.page(before, PAGE)
        return AuditPage(events, events.lastOrNull()?.id?.takeIf { events.size == PAGE })
    }

    private companion object {
        const val PAGE = 50
    }
}
