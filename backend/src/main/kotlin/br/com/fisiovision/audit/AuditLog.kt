package br.com.fisiovision.audit

import br.com.fisiovision.platform.persistence.schema.tables.references.AUDIT_EVENT
import br.com.fisiovision.platform.toDb
import org.jooq.DSLContext
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock
import java.time.temporal.ChronoUnit.DAYS

enum class AuditAction {
    CONTA_CRIADA,
    EMAIL_CONFIRMADO,
    EMAIL_TROCADO,
    LOGIN,
    LOGOUT,
    SESSAO_ENCERRADA,
    REFRESH_REUTILIZADO,
    SENHA_TROCADA,
    SENHA_REDEFINIDA,
    PROVEDOR_VINCULADO,
    PROVEDOR_DESVINCULADO,
    DADOS_EXPORTADOS,
    CONTA_EXCLUIDA,
    PAPEIS_ALTERADOS,
    CONTA_BLOQUEADA,
    CONTA_REATIVADA,
    AUDITORIA_CONSULTADA,
    FONTE_CRIADA,
    FONTE_ALTERADA,
    FONTE_EXCLUIDA,
    ARQUIVO_ENVIADO,

    /** A extração saiu na fase 10. Fica aqui porque a auditoria antiga pode ter a linha. */
    RASCUNHOS_EXTRAIDOS,
    CONTEUDO_CRIADO,
    CONTEUDO_EDITADO,
    CONTEUDO_ENVIADO,
    CONTEUDO_DEVOLVIDO,
    CONTEUDO_APROVADO,
    CONTEUDO_PUBLICADO,
    CONTEUDO_ARQUIVADO,
    CONTEUDO_DESCARTADO,
    CARTOES_GERADOS,
    CARTAO_PUBLICADO,
    CARTAO_ARQUIVADO,
    QUESTAO_CRIADA,
    QUESTAO_EDITADA,
    QUESTAO_PUBLICADA,
    QUESTAO_ARQUIVADA,
    QUESTAO_DESCARTADA,
    QUESTOES_GERADAS,
    SIMULADO_CRIADO,
    SIMULADO_EDITADO,
    SIMULADO_PUBLICADO,
    SIMULADO_ARQUIVADO,
    VIDEO_CRIADO,
    VIDEO_EDITADO,
    VIDEO_ENVIADO,
    VIDEO_PUBLICADO,
    VIDEO_ARQUIVADO,
    DIAGRAMA_CRIADO,
    DIAGRAMA_EDITADO,
    DIAGRAMA_PUBLICADO,
    DIAGRAMA_ARQUIVADO,
    CLINICO_CRIADO,
    CLINICO_EDITADO,
    CLINICO_REVISADO,
    CLINICO_PUBLICADO,
    CLINICO_ARQUIVADO,
    PLANO_ALTERADO,
}

data class AuditEventView(
    val id: Int,
    val at: String,
    val actorId: String?,
    val action: AuditAction,
    val targetId: String?,
    val ok: Boolean,
    val detail: String?,
)

/**
 * Trilha de auditoria. Guarda identificadores, nunca nome, e-mail, IP, senha ou token.
 * `detail` é para dado técnico curto, como a lista de papéis.
 */
@Service
class AuditLog(private val db: DSLContext, private val clock: Clock) {
    @Transactional
    fun record(
        action: AuditAction,
        actorId: String?,
        targetId: String? = actorId,
        ok: Boolean = true,
        detail: String? = null,
    ) {
        db.insertInto(AUDIT_EVENT)
            .set(AUDIT_EVENT.OCCURRED_AT, clock.instant().toDb())
            .set(AUDIT_EVENT.ACTOR_ID, actorId)
            .set(AUDIT_EVENT.ACTION, action.name)
            .set(AUDIT_EVENT.TARGET_ID, targetId)
            .set(AUDIT_EVENT.OUTCOME, if (ok) "OK" else "NEGADO")
            .set(AUDIT_EVENT.DETAIL, detail)
            .execute()
    }

    /** Do mais novo para o mais antigo. `before` é o id do último já visto. */
    @Transactional(readOnly = true)
    fun page(before: Int?, limit: Int): List<AuditEventView> =
        db.selectFrom(AUDIT_EVENT).where(AUDIT_EVENT.ID.lt(before ?: Int.MAX_VALUE))
            .orderBy(AUDIT_EVENT.ID.desc()).limit(limit).fetch {
                AuditEventView(
                    it.id!!,
                    it.occurredAt,
                    it.actorId,
                    AuditAction.valueOf(it.action),
                    it.targetId,
                    it.outcome == "OK",
                    it.detail,
                )
            }

    @Transactional(readOnly = true)
    fun about(userId: String): List<Map<String, Any?>> =
        db.select(AUDIT_EVENT.OCCURRED_AT, AUDIT_EVENT.ACTION, AUDIT_EVENT.OUTCOME).from(AUDIT_EVENT)
            .where(AUDIT_EVENT.ACTOR_ID.eq(userId).or(AUDIT_EVENT.TARGET_ID.eq(userId)))
            .orderBy(AUDIT_EVENT.ID).fetchMaps()

    @Scheduled(cron = "0 30 3 * * *")
    @Transactional
    fun purgeExpired() {
        val limit = clock.instant().minus(RETENTION_DAYS + 1, DAYS).toDb()
        db.deleteFrom(AUDIT_EVENT).where(AUDIT_EVENT.OCCURRED_AT.lt(limit)).execute()
    }

    private companion object {
        const val RETENTION_DAYS = 365L
    }
}
