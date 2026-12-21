package br.com.fisiovision.identity.account

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.identity.IdentityProperties
import br.com.fisiovision.identity.PrivacyProperties
import br.com.fisiovision.identity.privacy.PrivacyNotice
import br.com.fisiovision.identity.session.Sessions
import br.com.fisiovision.identity.session.TokenPair
import br.com.fisiovision.platform.RateLimiter
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.RuleException
import org.springframework.http.HttpStatus
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import java.time.Clock
import java.time.Duration
import java.time.ZoneId

/**
 * Regras da conta. Não é transacional de propósito: o hash da senha é lento e acontece fora do banco;
 * cada passo em [Accounts] e [Sessions] abre a própria transação curta.
 */
@Service
class AccountService(
    private val accounts: Accounts,
    private val sessions: Sessions,
    private val passwords: Passwords,
    private val messages: AccountMessages,
    private val audit: AuditLog,
    private val notice: PrivacyNotice,
    private val identity: IdentityProperties,
    private val privacy: PrivacyProperties,
    private val clock: Clock,
) {
    // Por e-mail, exista a conta ou não. Se só contas reais travassem, a trava revelaria quem tem cadastro.
    private val wrongByEmail = RateLimiter(10, Duration.ofMinutes(15), clock)

    // Uma turma inteira sai pela mesma rede da faculdade: o limite por IP é folgado.
    private val wrongByIp = RateLimiter(100, Duration.ofMinutes(15), clock)
    private val mailByAddress = RateLimiter(3, Duration.ofHours(1), clock)
    private val mailByIp = RateLimiter(60, Duration.ofHours(1), clock)

    val registrationOpen get() = messages.enabled && privacy.configured

    /** Responde igual com e-mail novo ou já cadastrado. Quem tem acesso à caixa descobre por lá. */
    fun register(name: String, email: String, password: String, noticeVersion: String, ip: String) {
        if (!registrationOpen) {
            throw ApiException(
                HttpStatus.SERVICE_UNAVAILABLE,
                "CADASTRO_FECHADO",
                "O cadastro está fechado no momento.",
            )
        }
        notice.requireCurrent(noticeVersion)
        passwords.requireStrong(password, email)
        mailByIp.hit(ip)
        val hash = passwords.hash(password)
        val created = accounts.create(email, name, hash, verified = false, noticeVersion)
        if (created != null) {
            audit.record(AuditAction.CONTA_CRIADA, created.id)
            messages.confirmEmail(created, accounts.createLink(created.id, TokenPurpose.CONFIRMAR_EMAIL))
        } else {
            accounts.byEmail(email)?.takeIf { allowMail(email) }?.let {
                messages.alreadyRegistered(it, accounts.createLink(it.id, TokenPurpose.REDEFINIR_SENHA))
            }
        }
    }

    /**
     * Exige a senha além do link. Sem isso, alguém cadastraria o e-mail de outra pessoa com senha própria
     * e bastaria a vítima clicar em "confirmar" para a conta ficar pronta para o intruso.
     */
    fun confirmEmail(token: String, password: String, device: String, ip: String): TokenPair {
        wrongByIp.check(ip)
        val account =
            accounts.findLink(token, TokenPurpose.CONFIRMAR_EMAIL)?.let { accounts.byId(it.userId) }
                ?: throw expiredLink()
        requirePassword(account, password, ip)
        requireActive(account)
        if (!accounts.consumeLink(token)) throw expiredLink()
        verified(account)
        return sessions.open(account.id, device)
    }

    fun login(email: String, password: String, device: String, ip: String): TokenPair {
        wrongByIp.check(ip)
        val account = accounts.byEmail(email)
        if (account == null) {
            wrongByEmail.check(normalizeEmail(email))
            passwords.matches(password, null)
            wrongByEmail.hit(normalizeEmail(email))
            wrongByIp.hit(ip)
            // Sem o e-mail tentado: a trilha não guarda dado pessoal, nem de quem não tem conta.
            audit.record(AuditAction.LOGIN, actorId = null, targetId = null, ok = false, detail = "conta inexistente")
            throw wrongCredentials()
        }
        requirePassword(account, password, ip)
        requireActive(account)
        if (!account.verified) {
            if (allowMail(
                    email,
                )
            ) {
                messages.confirmEmail(account, accounts.createLink(account.id, TokenPurpose.CONFIRMAR_EMAIL))
            }
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "EMAIL_NAO_CONFIRMADO",
                "Falta confirmar seu e-mail. Mandamos um link novo para você.",
            )
        }
        if (passwords.outdated(account.passwordHash!!)) accounts.setPassword(account.id, passwords.hash(password))
        return sessions.open(account.id, device)
    }

    fun forgotPassword(email: String, ip: String) {
        mailByIp.hit(ip)
        val account = accounts.byEmail(email) ?: return
        if (allowMail(
                email,
            )
        ) {
            messages.resetPassword(account, accounts.createLink(account.id, TokenPurpose.REDEFINIR_SENHA))
        }
    }

    /** Quem abriu o link provou ter a caixa de e-mail, então a conta sai confirmada. */
    fun resetPassword(token: String, password: String) {
        val account =
            accounts.findLink(token, TokenPurpose.REDEFINIR_SENHA)?.let { accounts.byId(it.userId) }
                ?: throw expiredLink()
        passwords.requireStrong(password, account.email)
        val hash = passwords.hash(password)
        if (!accounts.consumeLink(token)) throw expiredLink()
        accounts.setPassword(account.id, hash)
        verified(account)
        sessions.closeAll(account.id)
        wrongByEmail.reset(account.email)
        audit.record(AuditAction.SENHA_REDEFINIDA, account.id)
        messages.passwordChanged(account)
    }

    fun changePassword(user: CurrentUser, current: String?, new: String) {
        val account = confirmIdentity(user, current)
        passwords.requireStrong(new, account.email)
        accounts.setPassword(account.id, passwords.hash(new))
        sessions.closeAll(account.id, except = user.sessionId)
        audit.record(AuditAction.SENHA_TROCADA, account.id)
        messages.passwordChanged(account)
    }

    fun requestEmailChange(user: CurrentUser, newEmail: String, password: String?) {
        val account = confirmIdentity(user, password)
        if (!allowMail(newEmail)) return
        messages.emailChangeRequested(account)
        // Endereço já usado por outra conta: nada é enviado e a resposta é a mesma.
        if (accounts.byEmail(newEmail) == null) {
            messages.confirmNewEmail(
                account,
                normalizeEmail(newEmail),
                accounts.createLink(account.id, TokenPurpose.TROCAR_EMAIL, newEmail),
            )
        }
    }

    fun confirmEmailChange(token: String) {
        val link = accounts.findLink(token, TokenPurpose.TROCAR_EMAIL) ?: throw expiredLink()
        if (!accounts.consumeLink(token) || !accounts.setEmail(link.userId, link.newEmail!!)) throw expiredLink()
        audit.record(AuditAction.EMAIL_TROCADO, link.userId)
    }

    fun updateProfile(user: CurrentUser, name: String, timezone: String) {
        if (timezone !in
            ZoneId.getAvailableZoneIds()
        ) {
            throw RuleException("FUSO_INVALIDO", "Este fuso horário não existe.")
        }
        accounts.setProfile(user.id, name, timezone)
    }

    fun delete(user: CurrentUser, password: String?) {
        val account = confirmIdentity(user, password)
        requireAnotherAdmin(account.id)
        sessions.closeAll(account.id)
        accounts.delete(account.id)
        audit.record(AuditAction.CONTA_EXCLUIDA, account.id)
    }

    fun unlink(user: CurrentUser, provider: String, password: String?) {
        val account = confirmIdentity(user, password)
        if (account.passwordHash == null && accounts.providers(user.id).size < 2) {
            throw RuleException("UNICA_ENTRADA", "Crie uma senha antes. Sem ela você ficaria sem como entrar.")
        }
        if (accounts.unlink(
                user.id,
                provider,
            )
        ) {
            audit.record(AuditAction.PROVEDOR_DESVINCULADO, user.id, detail = provider)
        }
    }

    /** Ação delicada pede a senha de novo. Conta sem senha precisa ter entrado há pouco. */
    fun confirmIdentity(user: CurrentUser, password: String?): Account {
        val account = accounts.byId(user.id) ?: throw wrongCredentials()
        if (account.passwordHash != null) {
            requirePassword(account, password.orEmpty(), ip = null)
        } else if (!sessions.openedWithin(user.sessionId, Duration.ofMinutes(10))) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "ENTRE_DE_NOVO",
                "Por segurança, saia e entre de novo antes de fazer isto.",
            )
        }
        return account
    }

    fun requireAnotherAdmin(leavingId: String) {
        val admins = accounts.activeAdmins()
        if (leavingId in admins && admins.size == 1) {
            throw RuleException("ULTIMO_ADMIN", "Esta é a única conta de administração. Promova outra pessoa antes.")
        }
    }

    @Scheduled(cron = "0 50 3 * * *")
    fun purge() = accounts.purge(clock.instant().minus(Duration.ofDays(7)).toDb())

    /** Só depois da senha certa: antes disso, a resposta diria a um estranho que a conta existe. */
    private fun requireActive(account: Account) {
        if (account.status == AccountStatus.BLOQUEADA) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "CONTA_BLOQUEADA",
                "Esta conta está bloqueada. Fale com a administração.",
            )
        }
    }

    private fun requirePassword(account: Account, password: String, ip: String?) {
        wrongByEmail.check(account.email)
        if (passwords.matches(password, account.passwordHash)) {
            wrongByEmail.reset(account.email)
            return
        }
        audit.record(AuditAction.LOGIN, actorId = null, targetId = account.id, ok = false)
        wrongByEmail.hit(account.email)
        // Dentro da conta não é 401: o navegador entenderia como sessão vencida e repetiria a tentativa.
        if (ip == null) throw RuleException("SENHA_INCORRETA", "A senha não confere.")
        wrongByIp.hit(ip)
        throw wrongCredentials()
    }

    /** E-mail passou a ser comprovado: por link, por senha nova ou por provedor externo. */
    fun verified(account: Account) {
        if (!account.verified) {
            accounts.markVerified(account.id)
            audit.record(AuditAction.EMAIL_CONFIRMADO, account.id)
        }
        if (account.email == normalizeEmail(identity.firstAdminEmail) && accounts.activeAdmins().isEmpty()) {
            accounts.addRole(account.id, "ADMIN")
            audit.record(AuditAction.PAPEIS_ALTERADOS, actorId = null, targetId = account.id, detail = "ADMIN inicial")
        }
    }

    private fun allowMail(email: String): Boolean = runCatching { mailByAddress.hit(normalizeEmail(email)) }.isSuccess

    private fun wrongCredentials() =
        ApiException(HttpStatus.UNAUTHORIZED, "CREDENCIAIS_INVALIDAS", "E-mail ou senha incorretos.")

    private fun expiredLink() = RuleException("LINK_INVALIDO", "Este link venceu ou já foi usado. Peça outro.")
}
