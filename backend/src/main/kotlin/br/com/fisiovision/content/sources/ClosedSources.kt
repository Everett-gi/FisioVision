package br.com.fisiovision.content.sources

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.SourceRights
import br.com.fisiovision.platform.files.FileVault
import br.com.fisiovision.platform.persistence.BackupService
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_MODEL
import br.com.fisiovision.platform.persistence.schema.tables.references.CLINICAL_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CLINICAL_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_ITEM
import br.com.fisiovision.platform.persistence.schema.tables.references.CONTENT_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.DIAGRAM_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.PDF_MARK
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION_REFERENCE
import br.com.fisiovision.platform.persistence.schema.tables.references.QUESTION_VERSION
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.Field
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate

/** Uma fonte cuja licença não serve (ADR-0013), e o que ainda depende dela. */
data class ClosedSource(
    val id: String,
    val title: String,
    val license: String?,
    /** O PDF está no servidor e vai junto. */
    val fileStored: Boolean,
    /** Destaques e notas de quem estudou neste PDF. Vão junto. */
    val marks: Int,
    /** Casos que vieram com o app e ninguém editou. Vão junto. */
    val shippedDrafts: List<String>,
    /** O que cita a fonte e não sai sozinho. Enquanto houver, a fonte fica. */
    val uses: List<String>,
)

/**
 * Tira do banco as fontes sem licença aberta. Só roda quando o dono manda, e copia o banco antes.
 * O que ele publicou ou escreveu nunca é apagado: a fonte citada fica, com o aviso de onde.
 */
@Service
class ClosedSources(
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
    private val backups: BackupService,
    private val vault: FileVault,
    private val audit: AuditLog,
) {
    fun list(): List<ClosedSource> = transactions.execute { closed() }

    /** Apaga as que nada segura e devolve as que ficaram. */
    fun delete(actorId: String): List<ClosedSource> {
        val before = list()
        if (before.none { it.uses.isEmpty() }) return before
        backups.backup()
        val files = transactions.execute { closed().filter { it.uses.isEmpty() }.flatMap { delete(it, actorId) } }
        // Só depois de o banco confirmar: se ele desfizesse, a fonte ficaria sem o arquivo.
        files.forEach(vault::delete)
        return list()
    }

    /** Devolve os arquivos cifrados que ficaram sem dono. */
    private fun delete(source: ClosedSource, actorId: String): List<String> {
        val drafts = shipped(source.id).map { it.first }
        db.deleteFrom(CLINICAL_ITEM).where(CLINICAL_ITEM.ID.`in`(drafts)).execute()
        val files = db.select(SOURCE_FILE.STORAGE_ID).from(SOURCE_FILE)
            .where(SOURCE_FILE.SOURCE_ID.eq(source.id), SOURCE_FILE.STORAGE_ID.isNotNull)
            .fetch { it.value1()!! }
        db.deleteFrom(SOURCE).where(SOURCE.ID.eq(source.id)).execute()
        audit.record(AuditAction.FONTE_EXCLUIDA, actorId, source.id, detail = "sem licença aberta")
        return files
    }

    private fun closed(): List<ClosedSource> = db.selectFrom(SOURCE).orderBy(SOURCE.TITLE).fetch()
        .filterNot { OpenLicense.accepts(SourceRights.valueOf(it.rights), it.license) }
        .map { source ->
            val files = SOURCE_FILE.SOURCE_ID.eq(source.id)
            ClosedSource(
                id = source.id,
                title = source.title,
                license = source.license,
                fileStored = db.fetchExists(SOURCE_FILE, files, SOURCE_FILE.STORAGE_ID.isNotNull),
                marks = db.fetchCount(
                    PDF_MARK.join(SOURCE_FILE).on(PDF_MARK.FILE_SHA256.eq(SOURCE_FILE.SHA256)),
                    files,
                ),
                shippedDrafts = shipped(source.id).map { it.second },
                uses = uses(source.id),
            )
        }

    private fun uses(id: String): List<String> = buildList {
        val names = db.fetchCount(ANATOMY_CONCEPT, ANATOMY_CONCEPT.NAME_PT_SOURCE.eq(id))
        if (names > 0) add("Nome em português de $names estruturas")
        if (db.fetchExists(ANATOMY_MODEL, ANATOMY_MODEL.SOURCE_ID.eq(id))) add("Modelo 3D")
        db.selectDistinct(ANATOMY_CONCEPT.NAME_PT, ANATOMY_CONCEPT.NAME_EN).from(CONTENT_REFERENCE)
            .join(CONTENT_ITEM).on(CONTENT_ITEM.ID.eq(CONTENT_REFERENCE.ITEM_ID))
            .join(ANATOMY_CONCEPT).on(ANATOMY_CONCEPT.ID.eq(CONTENT_ITEM.CONCEPT_ID))
            .where(CONTENT_REFERENCE.SOURCE_ID.eq(id))
            .fetch().forEach { add("Ficha: ${it.value1() ?: it.value2()}") }
        val stem = DSL.field("json_extract({0}, '$.body.stem')", String::class.java, QUESTION_VERSION.PAYLOAD)
        db.selectDistinct(stem).from(QUESTION_REFERENCE)
            .join(QUESTION_VERSION).on(
                QUESTION_VERSION.QUESTION_ID.eq(QUESTION_REFERENCE.QUESTION_ID),
                QUESTION_VERSION.NUMBER.eq(QUESTION_REFERENCE.NUMBER),
            )
            .where(QUESTION_REFERENCE.SOURCE_ID.eq(id))
            .fetch().forEach { add("Questão: ${it.value1()}") }
        db.select(VIDEO.TITLE).from(VIDEO).where(VIDEO.SOURCE_ID.eq(id))
            .fetch().forEach { add("Vídeo: ${it.value1()}") }
        db.selectDistinct(DIAGRAM_VERSION.TITLE).from(DIAGRAM_VERSION).where(cites(DIAGRAM_VERSION.PAYLOAD, id))
            .fetch().forEach { add("Mapa ou linha do tempo: ${it.value1()}") }
        db.selectDistinct(CLINICAL_VERSION.TITLE).from(CLINICAL_VERSION)
            .join(CLINICAL_ITEM).on(CLINICAL_ITEM.ID.eq(CLINICAL_VERSION.ITEM_ID))
            .where(cites(CLINICAL_VERSION.PAYLOAD, id), DSL.not(untouched()))
            .fetch().forEach { add("Caso ou protocolo: ${it.value1()}") }
    }

    private fun shipped(sourceId: String): List<Pair<String, String>> =
        db.select(CLINICAL_VERSION.ITEM_ID, CLINICAL_VERSION.TITLE).from(CLINICAL_VERSION)
            .join(CLINICAL_ITEM).on(CLINICAL_ITEM.ID.eq(CLINICAL_VERSION.ITEM_ID))
            .where(cites(CLINICAL_VERSION.PAYLOAD, sourceId), untouched())
            .fetch { it.value1()!! to it.value2()!! }

    /**
     * Veio com o app e ninguém mexeu: sem autor, nunca publicado e com a hora da edição igual à da criação.
     * As duas horas são lidas uma depois da outra, por isso a comparação vai só até o segundo.
     */
    private fun untouched(): Condition = CLINICAL_ITEM.CREATED_BY.isNull
        .and(CLINICAL_ITEM.PUBLISHED_VERSION.isNull)
        .and(CLINICAL_VERSION.AUTHOR_ID.isNull)
        .and(DSL.left(CLINICAL_VERSION.CREATED_AT, SECOND).eq(DSL.left(CLINICAL_VERSION.UPDATED_AT, SECOND)))

    /** No mapa, no caso e no protocolo a citação fica dentro do JSON, em qualquer profundidade. */
    private fun cites(payload: Field<String?>, sourceId: String): Condition = DSL.condition(
        "exists (select 1 from json_tree({0}) j where j.key in ('sourceId', 'guidelineId') and j.atom = {1})",
        payload,
        DSL.value(sourceId),
    )

    private companion object {
        /** `2026-12-21T10:15:30` */
        const val SECOND = 19
    }
}
