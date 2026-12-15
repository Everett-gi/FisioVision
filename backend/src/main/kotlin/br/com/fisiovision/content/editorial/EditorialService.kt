package br.com.fisiovision.content.editorial

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.platform.persistence.schema.tables.records.ContentVersionRecord
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

/**
 * Ciclo de vida do conteúdo: rascunho → em revisão → aprovado → publicado → arquivado.
 * Duas regras não têm exceção: nada vai à revisão sem fonte e página para cada campo preenchido,
 * e quem escreveu uma versão não a aprova.
 */
@Service
@Transactional
class EditorialService(private val store: EditorialStore, private val audit: AuditLog, private val clock: Clock) {
    fun createFicha(conceptId: String, actorId: String): ItemView {
        if (!store.conceptExists(
                conceptId,
            )
        ) {
            throw NotFoundException("ESTRUTURA_NAO_ENCONTRADA", "Esta estrutura não existe no catálogo.")
        }
        store.itemForConcept(ContentKind.FICHA_ANATOMICA, conceptId)?.let {
            throw ApiException(HttpStatus.CONFLICT, "FICHA_EXISTE", "Esta estrutura já tem ficha. Abra a existente.")
        }
        val itemId = store.createItem(ContentKind.FICHA_ANATOMICA, conceptId, actorId)
        store.createVersion(itemId, Draft(emptyMap(), emptyList()), VersionOrigin.MANUAL, actorId)
        audit.record(AuditAction.CONTEUDO_CRIADO, actorId, itemId)
        return store.item(itemId)!!
    }

    /** Rascunho vindo da extração automática. Volta nulo se a estrutura já tem ficha. */
    fun createExtracted(conceptId: String, draft: Draft, actorId: String): String? {
        if (store.itemForConcept(ContentKind.FICHA_ANATOMICA, conceptId) != null) return null
        val itemId = store.createItem(ContentKind.FICHA_ANATOMICA, conceptId, actorId)
        store.createVersion(itemId, clean(ContentKind.FICHA_ANATOMICA, draft), VersionOrigin.EXTRACAO, actorId)
        return itemId
    }

    /** Nova versão a partir da publicada. A publicada continua no ar até a nova ser publicada. */
    fun startRevision(itemId: String, actorId: String): ItemView {
        val item = require(itemId)
        if (item.open != null) throw RuleException("JA_EM_TRABALHO", "Esta ficha já tem uma versão em trabalho.")
        val base = item.published ?: throw RuleException("NADA_PUBLICADO", "Não há versão publicada para revisar.")
        store.createVersion(itemId, Draft(base.fields, base.references), VersionOrigin.MANUAL, actorId)
        audit.record(AuditAction.CONTEUDO_CRIADO, actorId, itemId, detail = "nova versão")
        return store.item(itemId)!!
    }

    fun edit(itemId: String, draft: Draft, actorId: String): ItemView {
        val version = open(itemId, VersionState.RASCUNHO, "Só rascunho pode ser editado. Retire da revisão antes.")
        store.replaceDraft(itemId, version.number, clean(kindOf(itemId), draft))
        audit.record(AuditAction.CONTEUDO_EDITADO, actorId, itemId)
        return store.item(itemId)!!
    }

    fun submit(itemId: String, actorId: String) {
        val version = open(itemId, VersionState.RASCUNHO, "Só rascunho pode ser enviado para revisão.")
        requireSourced(store.fields(version), store.item(itemId)!!.open!!.references)
        store.setState(itemId, version.number, VersionState.EM_REVISAO) {
            submittedAt = clock.instant().toDb()
            reviewNote = null
        }
        audit.record(AuditAction.CONTEUDO_ENVIADO, actorId, itemId)
    }

    /** Quem escreveu pode puxar de volta para corrigir antes da revisão. */
    fun withdraw(itemId: String, actorId: String) {
        val version = open(itemId, VersionState.EM_REVISAO, "Só dá para retirar o que está em revisão.")
        store.setState(itemId, version.number, VersionState.RASCUNHO)
        audit.record(AuditAction.CONTEUDO_DEVOLVIDO, actorId, itemId, detail = "retirado pelo autor")
    }

    fun sendBack(itemId: String, note: String, actorId: String) {
        if (note.isBlank()) throw RuleException("MOTIVO_FALTANDO", "Diga o que precisa mudar.")
        val version = open(itemId, VersionState.EM_REVISAO, "Só dá para devolver o que está em revisão.")
        store.setState(itemId, version.number, VersionState.RASCUNHO) {
            reviewerId = actorId
            reviewedAt = clock.instant().toDb()
            reviewNote = note.trim().take(MAX_NOTE)
        }
        audit.record(AuditAction.CONTEUDO_DEVOLVIDO, actorId, itemId)
    }

    fun approve(itemId: String, actorId: String) {
        val version = open(itemId, VersionState.EM_REVISAO, "Só dá para aprovar o que está em revisão.")
        if (version.authorId == actorId) {
            throw ApiException(
                HttpStatus.FORBIDDEN,
                "AUTOR_NAO_APROVA",
                "Quem escreveu esta versão não pode aprová-la. Peça a outra pessoa.",
            )
        }
        store.setState(itemId, version.number, VersionState.APROVADO) {
            reviewerId = actorId
            reviewedAt = clock.instant().toDb()
        }
        audit.record(AuditAction.CONTEUDO_APROVADO, actorId, itemId)
    }

    fun publish(itemId: String, actorId: String) {
        val version = open(itemId, VersionState.APROVADO, "Só conteúdo aprovado pode ser publicado.")
        store.publish(itemId, version.number, actorId)
        audit.record(AuditAction.CONTEUDO_PUBLICADO, actorId, itemId, detail = "versão ${version.number}")
    }

    fun archive(itemId: String, actorId: String) {
        if (require(itemId).published ==
            null
        ) {
            throw RuleException("NADA_PUBLICADO", "Não há versão publicada para arquivar.")
        }
        store.archive(itemId)
        audit.record(AuditAction.CONTEUDO_ARQUIVADO, actorId, itemId)
    }

    fun discard(itemId: String, actorId: String) {
        val version = open(itemId, VersionState.RASCUNHO, "Só rascunho pode ser descartado.")
        store.deleteDraft(itemId, version.number)
        audit.record(AuditAction.CONTEUDO_DESCARTADO, actorId, itemId)
    }

    private fun requireSourced(fields: Map<String, String>, references: List<Reference>) {
        if (fields.values.none(
                String::isNotBlank,
            )
        ) {
            throw RuleException("FICHA_VAZIA", "Preencha pelo menos um campo antes de enviar.")
        }
        val missing = fields.filterValues(String::isNotBlank).keys.filter { field ->
            references.none { it.field == field }
        }
        if (missing.isNotEmpty()) {
            throw RuleException(
                "SEM_FONTE",
                "Falta fonte e página em: ${missing.joinToString(", ") {
                    LABELS[it] ?: it
                }}.",
            )
        }
    }

    private fun clean(kind: ContentKind, draft: Draft): Draft {
        val unknown = (draft.fields.keys + draft.references.map { it.field }) - kind.fields.toSet()
        if (unknown.isNotEmpty()) {
            throw RuleException(
                "CAMPO_DESCONHECIDO",
                "Campo que não existe: ${unknown.joinToString()}",
            )
        }
        draft.references.forEach { reference ->
            if (!store.sourceExists(
                    reference.sourceId,
                )
            ) {
                throw RuleException("FONTE_DESCONHECIDA", "A fonte ${reference.sourceId} não está no acervo.")
            }
            if (reference.pageStart < 1 || reference.pageEnd < reference.pageStart) {
                throw RuleException(
                    "PAGINA_INVALIDA",
                    "Página inicial precisa ser 1 ou mais, e a final não pode vir antes dela.",
                )
            }
            store.sourcePageCount(reference.sourceId)?.takeIf { reference.pageEnd > it }?.let {
                throw RuleException("PAGINA_INVALIDA", "A fonte ${reference.sourceId} tem $it páginas.")
            }
        }
        val fields = draft.fields.mapValues { it.value.trim().take(MAX_FIELD) }.filterValues(String::isNotEmpty)
        return Draft(fields, draft.references)
    }

    private fun open(itemId: String, expected: VersionState, problem: String): ContentVersionRecord {
        require(itemId)
        val version = store.openVersion(itemId)
        if (version?.state != expected.name) throw RuleException("ESTADO_ERRADO", problem)
        return version
    }

    private fun require(itemId: String) =
        store.item(itemId) ?: throw NotFoundException("CONTEUDO_NAO_ENCONTRADO", "Este conteúdo não existe.")

    private fun kindOf(itemId: String) = require(itemId).kind

    private companion object {
        const val MAX_FIELD = 2_000
        const val MAX_NOTE = 1_000
        val LABELS = mapOf(
            "origem" to "origem",
            "insercao" to "inserção",
            "acao" to "ação",
            "inervacao" to "inervação",
            "observacao" to "observação",
        )
    }
}
