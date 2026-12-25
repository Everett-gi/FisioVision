package br.com.fisiovision.content.editorial

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.cards.CardService
import br.com.fisiovision.content.questions.QuestionService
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
 * Ciclo de vida do conteúdo: rascunho → publicado → arquivado. Só o dono do app publica, e publicar é
 * a conferência dele. A regra sem exceção: nada vai ao ar sem fonte e página para cada campo preenchido.
 */
@Service
@Transactional
class EditorialService(
    private val store: EditorialStore,
    private val cards: CardService,
    private val questions: QuestionService,
    private val audit: AuditLog,
    private val clock: Clock,
) {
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
        val itemId = store.createItem(ContentKind.FICHA_ANATOMICA, conceptId, FichaSetup(), actorId)
        store.createVersion(itemId, Draft(emptyMap(), emptyList()), VersionOrigin.MANUAL, actorId)
        audit.record(AuditAction.CONTEUDO_CRIADO, actorId, itemId)
        return store.item(itemId)!!
    }

    /**
     * Ficha que vem com o app, sem autor: entra como rascunho, para o dono conferir. Se a estrutura já tem
     * ficha, a do dono fica e esta não entra.
     */
    fun importDraft(conceptId: String, draft: Draft, setup: FichaSetup = FichaSetup()): Boolean {
        if (!store.conceptExists(conceptId)) {
            throw NotFoundException("ESTRUTURA_NAO_ENCONTRADA", "Esta estrutura não existe no catálogo.")
        }
        if (store.itemForConcept(ContentKind.FICHA_ANATOMICA, conceptId) != null) return false
        val clean = clean(setup.type ?: store.guessType(conceptId), draft)
        val itemId = store.createItem(ContentKind.FICHA_ANATOMICA, conceptId, setup, actorId = null)
        store.createVersion(itemId, clean, VersionOrigin.MANUAL, actorId = null, setup.checkedOn?.toString())
        audit.record(AuditAction.CONTEUDO_CRIADO, actorId = null, targetId = itemId, detail = "veio com o app")
        return true
    }

    /**
     * O arquivo mudou numa versão nova do app. Troca só o rascunho que veio daqui e em que ninguém mexeu: o que o
     * dono editou ou publicou fica como está.
     */
    fun refreshDraft(conceptId: String, draft: Draft, setup: FichaSetup): Boolean {
        val itemId = store.itemForConcept(ContentKind.FICHA_ANATOMICA, conceptId) ?: return false
        val open = store.untouchedDraft(itemId) ?: return false
        val clean = clean(setup.type ?: store.guessType(conceptId), draft)
        val checkedOn = setup.checkedOn?.toString()
        val sameText = store.fields(open) == clean.fields && open.aiCheckedOn == checkedOn &&
            store.item(itemId)!!.open!!.references.toSet() == clean.references.toSet()
        val setUp = store.setUp(itemId, conceptId, setup)
        if (sameText) return setUp
        store.refreshDraft(itemId, open.number, clean, checkedOn)
        audit.record(AuditAction.CONTEUDO_EDITADO, actorId = null, targetId = itemId, detail = "arquivo novo do app")
        return true
    }

    /** Nova versão a partir da publicada. A publicada continua no ar até a nova ser publicada. */
    fun startRevision(itemId: String, actorId: String): ItemView {
        val item = require(itemId)
        if (item.open != null) throw RuleException("JA_EM_TRABALHO", "Esta ficha já tem uma versão em trabalho.")
        val base = item.published ?: throw RuleException("NADA_PUBLICADO", "Não há versão publicada para revisar.")
        val draft = Draft(base.fields, base.references)
        store.createVersion(itemId, draft, VersionOrigin.MANUAL, actorId, base.aiCheckedOn)
        audit.record(AuditAction.CONTEUDO_CRIADO, actorId, itemId, detail = "nova versão")
        return store.item(itemId)!!
    }

    fun edit(itemId: String, draft: Draft, actorId: String): ItemView {
        val version = open(itemId, VersionState.RASCUNHO, "Só rascunho pode ser editado. Retire da revisão antes.")
        val clean = clean(store.typeOf(itemId), draft)
        val untouched = clean.fields == store.fields(version)
        store.replaceDraft(itemId, version.number, clean, actorId, version.aiCheckedOn.takeIf { untouched })
        audit.record(AuditAction.CONTEUDO_EDITADO, actorId, itemId)
        return store.item(itemId)!!
    }

    /**
     * Publicar é a conferência do dono: o rascunho só vai ao ar com fonte e página em cada campo.
     * Campo novo ganha cartão em rascunho. Com [contentChange], os cartões dos campos que mudaram voltam a
     * ser novos para quem estuda; sem ele (correção de texto), cada um mantém o progresso.
     */
    fun publish(itemId: String, actorId: String, contentChange: Boolean = false) {
        val version = open(itemId, VersionState.RASCUNHO, "Só rascunho pode ser publicado.")
        val after = store.fields(version)
        requireSourced(after, store.item(itemId)!!.open!!.references)
        val before = store.publishedVersion(itemId)?.let(store::fields).orEmpty()
        store.publish(itemId, version.number, actorId)
        cards.fichaPublished(itemId, before, after, contentChange, actorId)
        questions.fichaPublished(itemId, actorId)
        val detail = "versão ${version.number}" + if (contentChange) ", mudança de conteúdo" else ""
        audit.record(AuditAction.CONTEUDO_PUBLICADO, actorId, itemId, detail = detail)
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

    private fun clean(type: FichaType, draft: Draft): Draft {
        val unknown = (draft.fields.keys + draft.references.map { it.field }) - type.fields.toSet()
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

    private companion object {
        const val MAX_FIELD = 2_000

        /** Só os que mudam de nome para quem lê: `afluentes` já é a palavra. */
        val LABELS = mapOf(
            "insercao" to "inserção",
            "acao" to "ação",
            "inervacao" to "inervação",
            "observacao" to "observação",
            "pratica" to "na fisioterapia",
            "sai" to "de onde sai",
            "vem" to "de onde vem",
            "onde" to "onde fica",
            "passa" to "por onde passa",
            "ligacoes" to "ligações",
            "une" to "o que une",
            "articula" to "com quem se articula",
            "move" to "o que move",
            "sente" to "o que sente",
            "irriga" to "o que irriga",
            "drena" to "o que drena",
            "manda" to "para onde manda",
            "produz" to "o que produz",
            "envolve" to "o que envolve ou protege",
            "funcao" to "função",
            "limita" to "o que limita ou segura",
            "lesao" to "na lesão",
            "vasos" to "vasos e nervos",
            "embaixo" to "o que há embaixo",
        )
    }
}
