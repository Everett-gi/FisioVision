package br.com.fisiovision.identity.account

import br.com.fisiovision.platform.Tokens
import br.com.fisiovision.platform.persistence.schema.tables.records.UserAccountRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ACCOUNT_TOKEN
import br.com.fisiovision.platform.persistence.schema.tables.references.EXTERNAL_LOGIN
import br.com.fisiovision.platform.persistence.schema.tables.references.PRIVACY_ACKNOWLEDGEMENT
import br.com.fisiovision.platform.persistence.schema.tables.references.ROLE_PERMISSION
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ACCOUNT
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ROLE
import br.com.fisiovision.platform.toDb
import org.jooq.DSLContext
import org.springframework.stereotype.Repository
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.Duration
import java.util.UUID

enum class AccountStatus { ATIVA, BLOQUEADA }

enum class TokenPurpose(val validity: Duration) {
    CONFIRMAR_EMAIL(Duration.ofDays(2)),
    REDEFINIR_SENHA(Duration.ofHours(1)),
    TROCAR_EMAIL(Duration.ofHours(24)),
}

data class Account(
    val id: String,
    val email: String,
    val verified: Boolean,
    val passwordHash: String?,
    val name: String,
    val timezone: String,
    val status: AccountStatus,
    val createdAt: String,
) {
    // Igual ao da configuração: hash de senha não vai para log.
    override fun toString() = "Account(id=$id)"
}

data class AccountLink(val userId: String, val newEmail: String?)

fun normalizeEmail(email: String) = email.trim().lowercase()

/** Acesso às tabelas da conta. Transações curtas, sem regra e sem espera externa. */
@Repository
@Transactional
class Accounts(private val db: DSLContext, private val clock: Clock) {
    @Transactional(readOnly = true)
    fun byId(id: String): Account? = db.fetchOne(USER_ACCOUNT, USER_ACCOUNT.ID.eq(id))?.toAccount()

    @Transactional(readOnly = true)
    fun byEmail(email: String): Account? =
        db.fetchOne(USER_ACCOUNT, USER_ACCOUNT.EMAIL.eq(normalizeEmail(email)))?.toAccount()

    @Transactional(readOnly = true)
    fun byExternal(provider: String, subject: String): Account? = db.select(USER_ACCOUNT.asterisk()).from(USER_ACCOUNT)
        .join(EXTERNAL_LOGIN).on(EXTERNAL_LOGIN.USER_ID.eq(USER_ACCOUNT.ID))
        .where(EXTERNAL_LOGIN.PROVIDER.eq(provider), EXTERNAL_LOGIN.SUBJECT.eq(subject))
        .fetchOneInto(USER_ACCOUNT)?.toAccount()

    /** Nulo quando o e-mail já tem conta. A unicidade é do banco, então dois cadastros ao mesmo tempo não passam. */
    fun create(email: String, name: String, passwordHash: String?, verified: Boolean, noticeVersion: String): Account? {
        val now = clock.instant().toDb()
        val id = UUID.randomUUID().toString()
        val inserted = db.insertInto(USER_ACCOUNT)
            .set(USER_ACCOUNT.ID, id)
            .set(USER_ACCOUNT.EMAIL, normalizeEmail(email))
            .set(USER_ACCOUNT.EMAIL_VERIFIED_AT, now.takeIf { verified })
            .set(USER_ACCOUNT.PASSWORD_HASH, passwordHash)
            .set(USER_ACCOUNT.DISPLAY_NAME, name.trim())
            .set(USER_ACCOUNT.CREATED_AT, now)
            .onConflict(USER_ACCOUNT.EMAIL).doNothing()
            .execute()
        if (inserted == 0) return null
        db.insertInto(USER_ROLE).values(id, "ALUNO").execute()
        db.insertInto(PRIVACY_ACKNOWLEDGEMENT).values(id, noticeVersion, now).execute()
        return byId(id)
    }

    fun markVerified(id: String) {
        db.update(USER_ACCOUNT).set(USER_ACCOUNT.EMAIL_VERIFIED_AT, clock.instant().toDb())
            .where(USER_ACCOUNT.ID.eq(id), USER_ACCOUNT.EMAIL_VERIFIED_AT.isNull).execute()
    }

    fun setPassword(id: String, hash: String) {
        db.update(USER_ACCOUNT).set(USER_ACCOUNT.PASSWORD_HASH, hash).where(USER_ACCOUNT.ID.eq(id)).execute()
    }

    /** Falso quando outra conta ficou com o e-mail entre o pedido e a confirmação. */
    fun setEmail(id: String, email: String): Boolean {
        if (byEmail(email) != null) return false
        return db.update(USER_ACCOUNT).set(USER_ACCOUNT.EMAIL, normalizeEmail(email))
            .set(USER_ACCOUNT.EMAIL_VERIFIED_AT, clock.instant().toDb()).where(USER_ACCOUNT.ID.eq(id)).execute() == 1
    }

    fun setProfile(id: String, name: String, timezone: String) {
        db.update(USER_ACCOUNT).set(USER_ACCOUNT.DISPLAY_NAME, name.trim()).set(USER_ACCOUNT.TIMEZONE, timezone)
            .where(USER_ACCOUNT.ID.eq(id)).execute()
    }

    fun setStatus(id: String, status: AccountStatus) {
        db.update(USER_ACCOUNT).set(USER_ACCOUNT.STATUS, status.name).where(USER_ACCOUNT.ID.eq(id)).execute()
    }

    /** O resto vai junto por `ON DELETE CASCADE`. */
    fun delete(id: String) {
        db.deleteFrom(USER_ACCOUNT).where(USER_ACCOUNT.ID.eq(id)).execute()
    }

    @Transactional(readOnly = true)
    fun roles(id: String): Set<String> =
        db.select(USER_ROLE.ROLE_ID).from(USER_ROLE).where(USER_ROLE.USER_ID.eq(id)).fetchSet(USER_ROLE.ROLE_ID)
            .mapNotNullTo(sortedSetOf()) { it }

    @Transactional(readOnly = true)
    fun permissions(id: String): Set<String> = db.selectDistinct(ROLE_PERMISSION.PERMISSION_ID).from(USER_ROLE)
        .join(ROLE_PERMISSION).on(ROLE_PERMISSION.ROLE_ID.eq(USER_ROLE.ROLE_ID))
        .where(USER_ROLE.USER_ID.eq(id)).fetchSet(ROLE_PERMISSION.PERMISSION_ID)
        .mapNotNullTo(sortedSetOf()) { it }

    fun setRoles(id: String, roles: Set<String>) {
        db.deleteFrom(USER_ROLE).where(USER_ROLE.USER_ID.eq(id)).execute()
        roles.forEach { db.insertInto(USER_ROLE).values(id, it).execute() }
    }

    fun addRole(id: String, role: String) {
        db.insertInto(USER_ROLE).values(id, role).onConflictDoNothing().execute()
    }

    /** Administradores que conseguem entrar. Serve para nunca deixar o sistema sem nenhum. */
    @Transactional(readOnly = true)
    fun activeAdmins(): Set<String> =
        db.select(USER_ACCOUNT.ID).from(USER_ACCOUNT).join(USER_ROLE).on(USER_ROLE.USER_ID.eq(USER_ACCOUNT.ID))
            .where(
                USER_ROLE.ROLE_ID.eq("ADMIN"),
                USER_ACCOUNT.STATUS.eq("ATIVA"),
                USER_ACCOUNT.EMAIL_VERIFIED_AT.isNotNull,
            )
            .fetchSet(USER_ACCOUNT.ID).mapNotNullTo(mutableSetOf()) { it }

    @Transactional(readOnly = true)
    fun providers(id: String): List<String> =
        db.select(EXTERNAL_LOGIN.PROVIDER).from(EXTERNAL_LOGIN).where(EXTERNAL_LOGIN.USER_ID.eq(id))
            .orderBy(EXTERNAL_LOGIN.PROVIDER).fetch(EXTERNAL_LOGIN.PROVIDER).filterNotNull()

    /** Falso se essa identidade já é de outra conta, ou se a conta já tem uma desse provedor. */
    fun link(id: String, provider: String, subject: String): Boolean =
        db.insertInto(EXTERNAL_LOGIN).values(provider, subject, id, clock.instant().toDb())
            .onConflictDoNothing().execute() == 1

    fun unlink(id: String, provider: String): Boolean =
        db.deleteFrom(EXTERNAL_LOGIN).where(EXTERNAL_LOGIN.USER_ID.eq(id), EXTERNAL_LOGIN.PROVIDER.eq(provider))
            .execute() == 1

    /** Um link por finalidade: pedir outro invalida o anterior. */
    fun createLink(userId: String, purpose: TokenPurpose, newEmail: String? = null): String {
        val token = Tokens.create()
        db.deleteFrom(ACCOUNT_TOKEN)
            .where(ACCOUNT_TOKEN.USER_ID.eq(userId), ACCOUNT_TOKEN.PURPOSE.eq(purpose.name)).execute()
        db.insertInto(ACCOUNT_TOKEN)
            .set(ACCOUNT_TOKEN.TOKEN_HASH, Tokens.hash(token))
            .set(ACCOUNT_TOKEN.USER_ID, userId)
            .set(ACCOUNT_TOKEN.PURPOSE, purpose.name)
            .set(ACCOUNT_TOKEN.NEW_EMAIL, newEmail?.let(::normalizeEmail))
            .set(ACCOUNT_TOKEN.EXPIRES_AT, clock.instant().plus(purpose.validity).toDb())
            .execute()
        return token
    }

    @Transactional(readOnly = true)
    fun findLink(token: String, purpose: TokenPurpose): AccountLink? = db.fetchOne(
        ACCOUNT_TOKEN,
        ACCOUNT_TOKEN.TOKEN_HASH.eq(Tokens.hash(token)),
        ACCOUNT_TOKEN.PURPOSE.eq(purpose.name),
        ACCOUNT_TOKEN.EXPIRES_AT.gt(clock.instant().toDb()),
    )?.let { AccountLink(it.userId, it.newEmail) }

    /** Verdadeiro só para quem apagou a linha: dois cliques no mesmo link não valem dois usos. */
    fun consumeLink(token: String): Boolean =
        db.deleteFrom(ACCOUNT_TOKEN).where(ACCOUNT_TOKEN.TOKEN_HASH.eq(Tokens.hash(token))).execute() == 1

    fun purge(unverifiedBefore: String) {
        db.deleteFrom(ACCOUNT_TOKEN).where(ACCOUNT_TOKEN.EXPIRES_AT.lt(clock.instant().toDb())).execute()
        db.deleteFrom(USER_ACCOUNT)
            .where(USER_ACCOUNT.EMAIL_VERIFIED_AT.isNull, USER_ACCOUNT.CREATED_AT.lt(unverifiedBefore)).execute()
    }

    private fun UserAccountRecord.toAccount() = Account(
        id,
        email,
        emailVerifiedAt != null,
        passwordHash,
        displayName,
        timezone!!,
        AccountStatus.valueOf(status!!),
        createdAt,
    )
}
