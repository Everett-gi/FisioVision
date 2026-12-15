package br.com.fisiovision.identity.account

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.PrivacyProperties
import br.com.fisiovision.identity.privacy.PrivacyNotice
import br.com.fisiovision.identity.session.Sessions
import br.com.fisiovision.identity.session.TokenPair
import org.springframework.stereotype.Service

data class ExternalIdentity(
    val provider: String,
    val subject: String,
    val email: String?,
    val emailVerified: Boolean,
    val name: String?,
)

sealed interface ExternalResult {
    data class SignedIn(val tokens: TokenPair) : ExternalResult

    data object Linked : ExternalResult

    data class Refused(val code: String) : ExternalResult
}

/**
 * Entrada por Google (e Apple, quando houver conta). A identidade é o `sub` do provedor, nunca o e-mail:
 * duas contas com o mesmo e-mail só se juntam se a pessoa estiver logada nas duas.
 */
@Service
class ExternalLogins(
    private val accounts: Accounts,
    private val service: AccountService,
    private val sessions: Sessions,
    private val notice: PrivacyNotice,
    private val privacy: PrivacyProperties,
    private val audit: AuditLog,
) {
    fun complete(identity: ExternalIdentity, linkTo: String?, noticeVersion: String?, device: String): ExternalResult {
        if (linkTo != null) {
            if (!accounts.link(
                    linkTo,
                    identity.provider,
                    identity.subject,
                )
            ) {
                return ExternalResult.Refused("PROVEDOR_EM_USO")
            }
            audit.record(AuditAction.PROVEDOR_VINCULADO, linkTo, detail = identity.provider)
            return ExternalResult.Linked
        }

        accounts.byExternal(identity.provider, identity.subject)?.let { account ->
            if (account.status == AccountStatus.BLOQUEADA) return ExternalResult.Refused("CONTA_BLOQUEADA")
            return ExternalResult.SignedIn(sessions.open(account.id, device))
        }

        val email =
            identity.email?.takeIf { identity.emailVerified } ?: return ExternalResult.Refused("EMAIL_NAO_VERIFICADO")
        if (accounts.byEmail(email) != null) return ExternalResult.Refused("EMAIL_JA_CADASTRADO")
        if (!privacy.configured) return ExternalResult.Refused("CADASTRO_FECHADO")
        if (noticeVersion != notice.current.version) return ExternalResult.Refused("AVISO_NAO_LIDO")

        val name = identity.name?.takeIf(String::isNotBlank)?.take(80) ?: email.substringBefore('@')
        val account = accounts.create(email, name, passwordHash = null, verified = true, noticeVersion)
            ?: return ExternalResult.Refused("EMAIL_JA_CADASTRADO")
        accounts.link(account.id, identity.provider, identity.subject)
        audit.record(AuditAction.CONTA_CRIADA, account.id, detail = identity.provider)
        service.verified(account)
        return ExternalResult.SignedIn(sessions.open(account.id, device))
    }
}
