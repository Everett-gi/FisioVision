package br.com.fisiovision.identity.web

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.identity.PlanView
import br.com.fisiovision.identity.Plans
import br.com.fisiovision.identity.account.AccountService
import br.com.fisiovision.identity.account.Accounts
import br.com.fisiovision.identity.privacy.PrivacyNotice
import br.com.fisiovision.identity.session.SessionView
import br.com.fisiovision.identity.session.Sessions
import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.web.NotFoundException
import jakarta.servlet.http.HttpServletResponse
import jakarta.validation.Valid
import jakarta.validation.constraints.Email
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Size
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.ResponseEntity
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.Clock

data class MeView(
    val id: String,
    val name: String,
    val email: String,
    val timezone: String,
    val hasPassword: Boolean,
    val providers: List<String>,
    val roles: Set<String>,
    val permissions: Set<String>,
    val noticeAcknowledged: Boolean,
    val plan: PlanView,
)

data class ProfileRequest(
    @field:NotBlank @field:Size(max = 80) val name: String,
    @field:NotBlank @field:Size(max = 60) val timezone: String,
)

data class PasswordConfirmation(@field:Size(max = 200) val password: String?)

data class ChangePasswordRequest(@field:Size(max = 200) val current: String?, @field:Size(max = 200) val new: String)

data class ChangeEmailRequest(
    @field:NotBlank @field:Email @field:Size(max = 254) val email: String,
    @field:Size(max = 200) val password: String?,
)

data class AcknowledgeRequest(@field:NotBlank val noticeVersion: String)

/** Tudo aqui é da própria pessoa. O id vem sempre do token, nunca do pedido. */
@RestController
@RequestMapping("/api/v1/me")
class MeController(
    private val service: AccountService,
    private val accounts: Accounts,
    private val sessions: Sessions,
    private val notice: PrivacyNotice,
    private val personalData: List<PersonalData>,
    private val audit: AuditLog,
    private val clock: Clock,
    private val plans: Plans,
) {
    @GetMapping
    fun me(user: CurrentUser): MeView {
        val account =
            accounts.byId(user.id) ?: throw NotFoundException("CONTA_NAO_ENCONTRADA", "Esta conta não existe mais.")
        return MeView(
            account.id, account.name, account.email, account.timezone, account.passwordHash != null,
            accounts.providers(
                user.id,
            ),
            accounts.roles(user.id), accounts.permissions(user.id), notice.acknowledgedBy(user.id), plans.of(user.id),
        )
    }

    @PutMapping("/profile")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun updateProfile(user: CurrentUser, @Valid @RequestBody body: ProfileRequest) =
        service.updateProfile(user, body.name, body.timezone)

    @PostMapping("/password")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun changePassword(user: CurrentUser, @Valid @RequestBody body: ChangePasswordRequest) =
        service.changePassword(user, body.current, body.new)

    @PostMapping("/email")
    @ResponseStatus(HttpStatus.ACCEPTED)
    fun changeEmail(user: CurrentUser, @Valid @RequestBody body: ChangeEmailRequest) =
        service.requestEmailChange(user, body.email, body.password)

    @PostMapping("/privacy-notice")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun acknowledge(user: CurrentUser, @Valid @RequestBody body: AcknowledgeRequest) =
        notice.acknowledge(user.id, body.noticeVersion)

    @GetMapping("/sessions")
    fun sessions(user: CurrentUser): List<SessionView> = sessions.list(user.id, user.sessionId)

    @DeleteMapping("/sessions/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun closeSession(user: CurrentUser, @PathVariable id: String) {
        if (!sessions.closeOwn(
                user.id,
                id,
            )
        ) {
            throw NotFoundException("SESSAO_NAO_ENCONTRADA", "Este aparelho já não está conectado.")
        }
    }

    @PostMapping("/providers/{provider}/unlink")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun unlink(user: CurrentUser, @PathVariable provider: String, @Valid @RequestBody body: PasswordConfirmation) =
        service.unlink(user, provider, body.password)

    /** Cópia completa dos dados pessoais (LGPD, art. 18). POST porque pede a senha e fica na auditoria. */
    @PostMapping("/export")
    fun export(user: CurrentUser, @Valid @RequestBody body: PasswordConfirmation): ResponseEntity<Map<String, Any?>> {
        service.confirmIdentity(user, body.password)
        audit.record(AuditAction.DADOS_EXPORTADOS, user.id)
        val data = personalData.map {
            it.export(user.id)
        }.fold(mapOf<String, Any?>("geradoEm" to clock.instant().toString())) { a, b -> a + b }
        return ResponseEntity.ok().header(
            HttpHeaders.CONTENT_DISPOSITION,
            "attachment; filename=\"fisionation-meus-dados.json\"",
        ).body(data)
    }

    @PostMapping("/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun delete(user: CurrentUser, @Valid @RequestBody body: PasswordConfirmation, response: HttpServletResponse) {
        service.delete(user, body.password)
        AuthCookies.clear(response)
    }
}

data class LinkStart(val redirect: String)

/** Vincular provedor exige a senha agora; a volta do Google cai no fluxo de login, que lê esta marca. */
@RestController
@RequestMapping("/api/v1/me/providers")
class LinkController(private val service: AccountService) {
    @PostMapping("/{provider}/link")
    fun link(
        user: CurrentUser,
        @PathVariable provider: String,
        @Valid @RequestBody body: PasswordConfirmation,
        request: jakarta.servlet.http.HttpServletRequest,
    ): LinkStart {
        if (provider != "google") throw NotFoundException("PROVEDOR_DESCONHECIDO", "Este provedor não está disponível.")
        service.confirmIdentity(user, body.password)
        request.getSession(true).setAttribute(LINK_ATTRIBUTE, user.id)
        return LinkStart("/api/v1/auth/oauth2/authorization/$provider")
    }
}
