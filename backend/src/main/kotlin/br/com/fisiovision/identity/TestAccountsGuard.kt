package br.com.fisiovision.identity

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.account.AccountStatus
import br.com.fisiovision.identity.account.Accounts
import br.com.fisiovision.identity.session.Sessions
import org.slf4j.LoggerFactory
import org.springframework.beans.factory.SmartInitializingSingleton
import org.springframework.context.annotation.Profile
import org.springframework.stereotype.Component

/**
 * O banco do computador de desenvolvimento pode ir para o servidor com o conteúdo já conferido
 * (docs/OPERATIONS.md). As contas de teste iriam junto, e a senha delas é pública: está no repositório.
 * Fora do perfil dev, elas são bloqueadas e perdem os papéis antes de o servidor aceitar o primeiro pedido.
 */
@Component
@Profile("!dev")
class TestAccountsGuard(private val accounts: Accounts, private val sessions: Sessions, private val audit: AuditLog) :
    SmartInitializingSingleton {
    private val log = LoggerFactory.getLogger(javaClass)

    // Antes de a porta abrir: um ApplicationRunner só rodaria com o servidor já no ar.
    override fun afterSingletonsInstantiated() = lock()

    fun lock() = DevAccounts.EMAILS.mapNotNull(accounts::byEmail).forEach { account ->
        if (account.status == AccountStatus.BLOQUEADA && accounts.roles(account.id).isEmpty()) return@forEach
        accounts.setStatus(account.id, AccountStatus.BLOQUEADA)
        accounts.setRoles(account.id, emptySet())
        sessions.closeAll(account.id)
        audit.record(AuditAction.CONTA_BLOQUEADA, actorId = null, targetId = account.id, detail = "conta de teste")
        log.warn("Conta de teste do ambiente de desenvolvimento bloqueada: {}", account.id)
    }
}
