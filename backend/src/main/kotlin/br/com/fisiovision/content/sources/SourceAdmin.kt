package br.com.fisiovision.content.sources

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.SourceRights
import br.com.fisiovision.content.SourceType
import br.com.fisiovision.platform.files.FileVault
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_PAGE
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionTemplate
import java.nio.file.Files
import java.nio.file.Path
import java.security.DigestInputStream
import java.security.MessageDigest
import java.time.Clock
import java.util.HexFormat

data class SourceForm(
    @field:NotBlank @field:Size(max = 60) @field:Pattern(regexp = "[a-z0-9]+(-[a-z0-9]+)*") val id: String,
    val type: SourceType,
    @field:NotBlank @field:Size(max = 300) val title: String,
    @field:Size(max = 600) val authors: String?,
    @field:Size(max = 200) val publisher: String?,
    @field:Size(max = 60) val edition: String?,
    @field:Min(1500) @field:Max(2100) val year: Int?,
    @field:Size(max = 20) val isbn: String?,
    @field:Size(max = 100) val doi: String?,
    @field:Size(max = 500) @field:Pattern(regexp = "https?://.*") val url: String?,
    val rights: SourceRights,
    @field:Size(max = 100) val license: String?,
    @field:Size(max = 1000) val note: String?,
)

data class UploadResult(val sha256: String, val pages: Int, val pagesWithoutText: Int)

/** Cadastro de fontes pela aplicação. Arquivo enviado vai cifrado para o disco e o texto, para o banco. */
@Service
class SourceAdmin(
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
    private val vault: FileVault,
    private val audit: AuditLog,
    private val clock: Clock,
) {
    fun create(form: SourceForm, actorId: String) {
        validate(form)
        transactions.executeWithoutResult {
            if (db.fetchExists(SOURCE, SOURCE.ID.eq(form.id))) {
                throw ApiException(HttpStatus.CONFLICT, "FONTE_EXISTE", "Já existe uma fonte com este identificador.")
            }
            db.insertInto(SOURCE).set(record(form)).execute()
            audit.record(AuditAction.FONTE_CRIADA, actorId, form.id)
        }
    }

    fun update(id: String, form: SourceForm, actorId: String) {
        validate(form)
        if (form.id !=
            id
        ) {
            throw RuleException("ID_IMUTAVEL", "O identificador da fonte não muda: citações dependem dele.")
        }
        transactions.executeWithoutResult {
            val changed = db.update(SOURCE).set(record(form)).where(SOURCE.ID.eq(id)).execute()
            if (changed == 0) throw NotFoundException("FONTE_NAO_ENCONTRADA", "Esta fonte não existe no acervo.")
            audit.record(AuditAction.FONTE_ALTERADA, actorId, id)
        }
    }

    /**
     * Libera ou fecha a leitura do PDF para quem estuda. Liberar pede o motivo (licença aberta, autorização
     * de quem tem o direito); fica no registro da fonte e na auditoria.
     */
    fun setReading(id: String, open: Boolean, basis: String?, actorId: String) {
        val reason = basis?.trim()?.take(MAX_BASIS)?.ifEmpty { null }
        if (open && reason == null) {
            throw RuleException(
                "MOTIVO_FALTANDO",
                "Diga por que pode: licença aberta ou autorização de quem tem o direito sobre o material.",
            )
        }
        transactions.executeWithoutResult {
            val changed = db.update(SOURCE).set(SOURCE.READING, if (open) "LIBERADA" else "FECHADA")
                .set(SOURCE.READING_BASIS, reason).set(SOURCE.READING_CHANGED_AT, clock.instant().toDb())
                .set(SOURCE.READING_CHANGED_BY, actorId).where(SOURCE.ID.eq(id)).execute()
            if (changed == 0) throw NotFoundException("FONTE_NAO_ENCONTRADA", "Esta fonte não existe no acervo.")
            audit.record(
                AuditAction.FONTE_ALTERADA,
                actorId,
                id,
                detail = if (open) "leitura liberada" else "leitura fechada",
            )
        }
    }

    /**
     * O PDF chega num arquivo temporário. Daqui: hash, leitura, cópia cifrada, texto no banco.
     * Arquivo novo de uma fonte conta como versão nova. Mesmo arquivo já guardado é recusado.
     *
     * A carga inicial (`content/fontes.json`) registra o hash dos PDFs do acervo sem guardar o arquivo,
     * que não pode ir para o repositório. Quando o dono envia esse mesmo PDF, o registro é completado:
     * as citações já feitas continuam apontando para ele.
     */
    fun upload(sourceId: String, file: Path, actorId: String): UploadResult {
        if (!transactions.execute { db.fetchExists(SOURCE, SOURCE.ID.eq(sourceId)) }) {
            throw NotFoundException("FONTE_NAO_ENCONTRADA", "Esta fonte não existe no acervo.")
        }
        val sha256 = sha256(file)
        val known = transactions.execute {
            db.select(SOURCE_FILE.SOURCE_ID, SOURCE_FILE.STORAGE_ID).from(SOURCE_FILE)
                .where(SOURCE_FILE.SHA256.eq(sha256)).fetchOne()
        }
        if (known != null && known[SOURCE_FILE.STORAGE_ID] != null) {
            throw ApiException(
                HttpStatus.CONFLICT,
                "ARQUIVO_JA_CADASTRADO",
                "Este mesmo arquivo já está guardado no acervo.",
            )
        }
        if (known != null && known[SOURCE_FILE.SOURCE_ID] != sourceId) {
            throw ApiException(
                HttpStatus.CONFLICT,
                "ARQUIVO_DE_OUTRA_FONTE",
                "Este arquivo está cadastrado na fonte ${known[SOURCE_FILE.SOURCE_ID]}. Envie por ela.",
            )
        }
        val facts = PdfInspector.inspect(file)
        val storageId = vault.store(file)
        try {
            transactions.executeWithoutResult {
                if (known == null) {
                    db.insertInto(SOURCE_FILE)
                        .set(SOURCE_FILE.SHA256, sha256)
                        .set(SOURCE_FILE.SOURCE_ID, sourceId)
                        .set(SOURCE_FILE.FILE_NAME, "$sourceId.pdf")
                        .set(SOURCE_FILE.PAGE_COUNT, facts.pages.size)
                        .set(SOURCE_FILE.PAGES_WITHOUT_TEXT, facts.pagesWithoutText)
                        .set(SOURCE_FILE.REGISTERED_AT, clock.instant().toDb())
                        .execute()
                }
                // A contagem de páginas passa a ser a lida do arquivo, não a declarada na carga inicial.
                val stored = db.update(SOURCE_FILE)
                    .set(SOURCE_FILE.PAGE_COUNT, facts.pages.size)
                    .set(SOURCE_FILE.PAGES_WITHOUT_TEXT, facts.pagesWithoutText)
                    .set(SOURCE_FILE.STORAGE_ID, storageId)
                    .set(SOURCE_FILE.BYTE_SIZE, Files.size(file).toInt())
                    .set(SOURCE_FILE.UPLOADED_BY, actorId)
                    .where(SOURCE_FILE.SHA256.eq(sha256), SOURCE_FILE.STORAGE_ID.isNull)
                    .execute()
                // Outro envio do mesmo arquivo terminou primeiro.
                if (stored == 0) {
                    throw ApiException(
                        HttpStatus.CONFLICT,
                        "ARQUIVO_JA_CADASTRADO",
                        "Este mesmo arquivo já está guardado no acervo.",
                    )
                }
                facts.pages.forEachIndexed { index, text ->
                    db.insertInto(SOURCE_PAGE).values(sha256, index + 1, text.trim()).execute()
                }
                audit.record(AuditAction.ARQUIVO_ENVIADO, actorId, sourceId, detail = "${facts.pages.size} páginas")
            }
        } catch (error: RuntimeException) {
            vault.delete(storageId) // o banco não guardou: o arquivo cifrado não pode ficar órfão
            throw error
        }
        return UploadResult(sha256, facts.pages.size, facts.pagesWithoutText)
    }

    private fun validate(form: SourceForm) {
        if (form.rights == SourceRights.LICENCA_ABERTA && form.license.isNullOrBlank()) {
            throw RuleException("LICENCA_FALTANDO", "Fonte com licença aberta precisa dizer qual licença.")
        }
    }

    private fun record(form: SourceForm) = db.newRecord(SOURCE).apply {
        id = form.id
        type = form.type.name
        title = form.title.trim()
        authors = form.authors?.trim()?.ifEmpty { null }
        publisher = form.publisher?.trim()?.ifEmpty { null }
        edition = form.edition?.trim()?.ifEmpty { null }
        publishedYear = form.year
        isbn = form.isbn?.trim()?.ifEmpty { null }
        doi = form.doi?.trim()?.ifEmpty { null }
        url = form.url?.trim()?.ifEmpty { null }
        rights = form.rights.name
        license = form.license?.trim()?.ifEmpty { null }
        editorialNote = form.note?.trim()?.ifEmpty { null }
    }

    private fun sha256(file: Path): String {
        val digest = MessageDigest.getInstance("SHA-256")
        DigestInputStream(Files.newInputStream(file), digest).use {
            it.transferTo(java.io.OutputStream.nullOutputStream())
        }
        return HexFormat.of().formatHex(digest.digest())
    }

    private companion object {
        const val MAX_BASIS = 500
    }
}
