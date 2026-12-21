package br.com.fisiovision.identity.privacy

import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.identity.PrivacyProperties
import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.persistence.schema.tables.references.ACCOUNT_TOKEN
import br.com.fisiovision.platform.persistence.schema.tables.references.EXTERNAL_LOGIN
import br.com.fisiovision.platform.persistence.schema.tables.references.PRIVACY_ACKNOWLEDGEMENT
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ACCOUNT
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_PLAN
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ROLE
import br.com.fisiovision.platform.persistence.schema.tables.references.USER_SESSION
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.json.JsonMapper
import tools.jackson.module.kotlin.readValue
import java.time.Clock

data class NoticeSection(val title: String, val items: List<String>)

data class NoticeView(
    val version: String,
    val reviewedByLawyer: Boolean,
    val controller: String,
    val contact: String,
    val sections: List<NoticeSection>,
)

/** O aviso é conteúdo: muda em `content/aviso-privacidade.json`, com versão nova. */
@Component
class PrivacyNotice(
    json: JsonMapper,
    properties: FisioVisionProperties,
    privacy: PrivacyProperties,
    private val db: DSLContext,
    private val clock: Clock,
) {
    private data class File(val version: String, val reviewedByLawyer: Boolean, val sections: List<NoticeSection>)

    val current: NoticeView = json.readValue<File>(properties.contentDir.resolve("aviso-privacidade.json").toFile())
        .let { NoticeView(it.version, it.reviewedByLawyer, privacy.controller, privacy.contact, it.sections) }

    fun requireCurrent(version: String) {
        if (version != current.version) {
            throw RuleException(
                "AVISO_DESATUALIZADO",
                "O aviso de privacidade mudou. Recarregue a página e leia a versão nova.",
            )
        }
    }

    @Transactional
    fun acknowledge(userId: String, version: String) {
        requireCurrent(version)
        db.insertInto(PRIVACY_ACKNOWLEDGEMENT).values(userId, version, clock.instant().toDb())
            .onConflictDoNothing().execute()
    }

    @Transactional(readOnly = true)
    fun acknowledgedBy(userId: String): Boolean = db.fetchExists(
        PRIVACY_ACKNOWLEDGEMENT,
        PRIVACY_ACKNOWLEDGEMENT.USER_ID.eq(userId),
        PRIVACY_ACKNOWLEDGEMENT.NOTICE_VERSION.eq(current.version),
    )
}

@Component
class IdentityPersonalData(private val db: DSLContext, private val audit: AuditLog) : PersonalData {
    override val tables =
        setOf(
            "user_account",
            "user_role",
            "external_login",
            "user_session",
            "account_token",
            "privacy_acknowledgement",
            "user_plan",
        )

    @Transactional(readOnly = true)
    override fun export(userId: String): Map<String, Any?> {
        val account = db.fetchOne(USER_ACCOUNT, USER_ACCOUNT.ID.eq(userId)) ?: return emptyMap()
        return mapOf(
            "conta" to mapOf(
                "id" to account.id,
                "nome" to account.displayName,
                "email" to account.email,
                "emailConfirmadoEm" to account.emailVerifiedAt,
                "fusoHorario" to account.timezone,
                "criadaEm" to account.createdAt,
                "temSenha" to (account.passwordHash != null),
                "papeis" to
                    db.select(
                        USER_ROLE.ROLE_ID,
                    ).from(USER_ROLE).where(USER_ROLE.USER_ID.eq(userId)).fetch(USER_ROLE.ROLE_ID),
            ),
            "loginsExternos" to db.select(EXTERNAL_LOGIN.PROVIDER, EXTERNAL_LOGIN.SUBJECT, EXTERNAL_LOGIN.LINKED_AT)
                .from(EXTERNAL_LOGIN).where(EXTERNAL_LOGIN.USER_ID.eq(userId)).fetchMaps(),
            "aparelhos" to
                db.select(
                    USER_SESSION.DEVICE,
                    USER_SESSION.CREATED_AT,
                    USER_SESSION.LAST_USED_AT,
                    USER_SESSION.REVOKED_AT,
                )
                    .from(USER_SESSION).where(USER_SESSION.USER_ID.eq(userId)).fetchMaps(),
            "pedidosPendentes" to db.select(ACCOUNT_TOKEN.PURPOSE, ACCOUNT_TOKEN.NEW_EMAIL, ACCOUNT_TOKEN.EXPIRES_AT)
                .from(ACCOUNT_TOKEN).where(ACCOUNT_TOKEN.USER_ID.eq(userId)).fetchMaps(),
            "avisosDePrivacidadeLidos" to
                db.select(PRIVACY_ACKNOWLEDGEMENT.NOTICE_VERSION, PRIVACY_ACKNOWLEDGEMENT.ACKNOWLEDGED_AT)
                    .from(PRIVACY_ACKNOWLEDGEMENT).where(PRIVACY_ACKNOWLEDGEMENT.USER_ID.eq(userId)).fetchMaps(),
            "plano" to db.select(USER_PLAN.PLAN, USER_PLAN.PAID_UNTIL, USER_PLAN.UPDATED_AT)
                .from(USER_PLAN).where(USER_PLAN.USER_ID.eq(userId)).fetchMaps(),
            "registroDeSeguranca" to audit.about(userId),
        )
    }
}
