package br.com.fisiovision.identity.session

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.account.AccountStatus
import br.com.fisiovision.identity.account.Accounts
import br.com.fisiovision.platform.Tokens
import br.com.fisiovision.platform.persistence.schema.tables.references.REFRESH_TOKEN
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_SESSION
import br.com.fisiovision.platform.toDb
import org.jooq.DSLContext
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.util.UUID

data class TokenPair(val access: String, val refresh: String)

data class SessionView(
    val id: String,
    val device: String,
    val createdAt: String,
    val lastUsedAt: String,
    val current: Boolean,
)

sealed interface RefreshResult {
    data class Renewed(val tokens: TokenPair) : RefreshResult

    /** Duas abas renovaram juntas. A outra já recebeu o cookie novo: basta repetir o pedido. */
    data object Racing : RefreshResult

    data object Refused : RefreshResult
}

/** Uma sessão por aparelho, com refresh token trocado a cada uso. */
@Service
@Transactional
class Sessions(
    private val db: DSLContext,
    private val accounts: Accounts,
    private val accessTokens: AccessTokens,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun open(userId: String, device: String): TokenPair {
        val now = clock.instant()
        val sessionId = UUID.randomUUID().toString()
        db.insertInto(USER_SESSION)
            .set(USER_SESSION.ID, sessionId)
            .set(USER_SESSION.USER_ID, userId)
            .set(USER_SESSION.DEVICE, device)
            .set(USER_SESSION.CREATED_AT, now.toDb())
            .set(USER_SESSION.LAST_USED_AT, now.toDb())
            .set(USER_SESSION.EXPIRES_AT, now.plus(IDLE).toDb())
            .execute()
        audit.record(AuditAction.LOGIN, userId)
        return issue(userId, sessionId, now)
    }

    // Devolve resultado em vez de lançar: uma exceção desfaria a revogação junto com a transação.
    fun refresh(token: String): RefreshResult {
        val now = clock.instant()
        val hash = Tokens.hash(token)
        val row = db.select(
            REFRESH_TOKEN.USED_AT,
            USER_SESSION.ID,
            USER_SESSION.USER_ID,
            USER_SESSION.CREATED_AT,
            USER_SESSION.EXPIRES_AT,
            USER_SESSION.REVOKED_AT,
        ).from(REFRESH_TOKEN).join(USER_SESSION).on(USER_SESSION.ID.eq(REFRESH_TOKEN.SESSION_ID))
            .where(REFRESH_TOKEN.TOKEN_HASH.eq(hash)).fetchOne() ?: return RefreshResult.Refused

        val sessionId = row[USER_SESSION.ID]!!
        val userId = row[USER_SESSION.USER_ID]!!
        if (row[USER_SESSION.REVOKED_AT] != null ||
            row[USER_SESSION.EXPIRES_AT]!! <= now.toDb()
        ) {
            return RefreshResult.Refused
        }

        row[REFRESH_TOKEN.USED_AT]?.let { usedAt ->
            if (usedAt > now.minus(RACE_WINDOW).toDb()) return RefreshResult.Racing
            // Token já trocado voltando: alguém tem uma cópia. Não dá para saber quem é o dono, então caem os dois.
            revoke(sessionId)
            audit.record(AuditAction.REFRESH_REUTILIZADO, userId, sessionId, ok = false)
            return RefreshResult.Refused
        }
        if (accounts.byId(userId)?.status != AccountStatus.ATIVA) return RefreshResult.Refused

        db.update(
            REFRESH_TOKEN,
        ).set(REFRESH_TOKEN.USED_AT, now.toDb()).where(REFRESH_TOKEN.TOKEN_HASH.eq(hash)).execute()
        val limit = Instant.parse(row[USER_SESSION.CREATED_AT]!!).plus(ABSOLUTE)
        db.update(USER_SESSION).set(USER_SESSION.LAST_USED_AT, now.toDb())
            .set(USER_SESSION.EXPIRES_AT, minOf(now.plus(IDLE), limit).toDb())
            .where(USER_SESSION.ID.eq(sessionId)).execute()
        return RefreshResult.Renewed(issue(userId, sessionId, now))
    }

    fun close(token: String) {
        val session = db.select(USER_SESSION.ID, USER_SESSION.USER_ID).from(REFRESH_TOKEN)
            .join(USER_SESSION).on(USER_SESSION.ID.eq(REFRESH_TOKEN.SESSION_ID))
            .where(REFRESH_TOKEN.TOKEN_HASH.eq(Tokens.hash(token))).fetchOne() ?: return
        revoke(session[USER_SESSION.ID]!!)
        audit.record(AuditAction.LOGOUT, session[USER_SESSION.USER_ID])
    }

    /** Só encerra sessão do próprio usuário; a de outra pessoa é como se não existisse. */
    fun closeOwn(userId: String, sessionId: String): Boolean {
        val owned = db.fetchExists(USER_SESSION, USER_SESSION.ID.eq(sessionId), USER_SESSION.USER_ID.eq(userId))
        if (!owned) return false
        revoke(sessionId)
        audit.record(AuditAction.SESSAO_ENCERRADA, userId, sessionId)
        return true
    }

    fun closeAll(userId: String, except: String? = null) {
        val open = db.select(USER_SESSION.ID).from(USER_SESSION)
            .where(USER_SESSION.USER_ID.eq(userId), USER_SESSION.REVOKED_AT.isNull).fetch(USER_SESSION.ID)
        open.filterNotNull().filter { it != except }.forEach(::revoke)
    }

    /** Obriga os aparelhos do usuário a renovar, para papel novo valer já e não em até 10 minutos. */
    fun reloadPermissions(userId: String) = accessTokens.revoke(userId)

    @Transactional(readOnly = true)
    fun list(userId: String, currentId: String?): List<SessionView> = db.selectFrom(USER_SESSION)
        .where(
            USER_SESSION.USER_ID.eq(userId),
            USER_SESSION.REVOKED_AT.isNull,
            USER_SESSION.EXPIRES_AT.gt(clock.instant().toDb()),
        )
        .orderBy(USER_SESSION.LAST_USED_AT.desc())
        .fetch { SessionView(it.id, it.device, it.createdAt, it.lastUsedAt, it.id == currentId) }

    @Transactional(readOnly = true)
    fun openedWithin(sessionId: String, period: Duration): Boolean = db.fetchExists(
        USER_SESSION,
        USER_SESSION.ID.eq(sessionId),
        USER_SESSION.CREATED_AT.gt(clock.instant().minus(period).toDb()),
    )

    @Scheduled(cron = "0 45 3 * * *")
    fun purge() {
        val limit = clock.instant().minus(KEEP_CLOSED).toDb()
        db.deleteFrom(USER_SESSION)
            .where(USER_SESSION.EXPIRES_AT.lt(limit).or(USER_SESSION.REVOKED_AT.lt(limit))).execute()
    }

    private fun revoke(sessionId: String) {
        db.update(USER_SESSION).set(USER_SESSION.REVOKED_AT, clock.instant().toDb())
            .where(USER_SESSION.ID.eq(sessionId), USER_SESSION.REVOKED_AT.isNull).execute()
        accessTokens.revoke(sessionId)
    }

    private fun issue(userId: String, sessionId: String, now: Instant): TokenPair {
        val refresh = Tokens.create()
        db.insertInto(REFRESH_TOKEN).set(REFRESH_TOKEN.TOKEN_HASH, Tokens.hash(refresh))
            .set(REFRESH_TOKEN.SESSION_ID, sessionId).set(REFRESH_TOKEN.ISSUED_AT, now.toDb()).execute()
        return TokenPair(accessTokens.issue(userId, sessionId, accounts.permissions(userId)), refresh)
    }

    companion object {
        val IDLE: Duration = Duration.ofDays(30)
        private val ABSOLUTE: Duration = Duration.ofDays(180)
        private val RACE_WINDOW: Duration = Duration.ofSeconds(10)
        private val KEEP_CLOSED: Duration = Duration.ofDays(7)
    }
}
