package br.com.fisiovision.library

import br.com.fisiovision.content.QuestionText
import br.com.fisiovision.content.ShelfItem
import br.com.fisiovision.platform.persistence.schema.tables.records.PdfMarkRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.PDF_MARK
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE_FILE
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.DSLContext
import org.springframework.http.HttpStatus
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.Clock

enum class MarkKind { DESTAQUE, MARCADOR }

enum class MarkColor { AMARELO, VERDE, AZUL, ROSA }

/**
 * Destaque: trecho guardado pelo texto (citação, contexto antes e depois) e pela posição no texto da
 * página, para a tela redesenhar em qualquer largura. Marcador: só a página, com nota opcional.
 */
data class MarkInput(
    val page: Int,
    val kind: MarkKind,
    val color: MarkColor?,
    val quote: String?,
    val prefix: String?,
    val suffix: String?,
    val startOffset: Int?,
    val endOffset: Int?,
    val note: String?,
)

data class MarkView(
    val id: String,
    val sourceId: String,
    val sourceTitle: String,
    val fileSha256: String,
    val page: Int,
    val kind: MarkKind,
    val color: MarkColor?,
    val quote: String?,
    val prefix: String?,
    val suffix: String?,
    val startOffset: Int?,
    val endOffset: Int?,
    val note: String?,
    val updatedAt: String,
)

/** Marcações de cada pessoa. Ninguém lê nem muda a marcação de outra: o dono da linha é conferido sempre. */
@Service
@Transactional
class MarkService(private val db: DSLContext, private val clock: Clock) {
    private val m = PDF_MARK

    fun save(userId: String, id: String, item: ShelfItem, input: MarkInput): MarkView {
        if (input.page !in 1..item.file.pageCount) {
            throw RuleException("PAGINA_INVALIDA", "Este PDF tem ${item.file.pageCount} páginas.")
        }
        val note = input.note?.trim()?.take(MAX_NOTE)?.ifEmpty { null }
        val existing = db.selectFrom(m).where(m.ID.eq(id)).fetchOne()
        if (existing != null) {
            if (existing.userId != userId || existing.fileSha256 != item.file.sha256) {
                throw ApiException(
                    HttpStatus.CONFLICT,
                    "MARCACAO_EXISTE",
                    "Este identificador de marcação já foi usado.",
                )
            }
            // O trecho não muda; cor e nota, sim.
            db.update(m).set(
                m.COLOR,
                if (existing.kind ==
                    MarkKind.DESTAQUE.name
                ) {
                    (input.color?.name ?: existing.color)
                } else {
                    null
                },
            )
                .set(m.NOTE, note).set(m.UPDATED_AT, now()).where(m.ID.eq(id)).execute()
            return view(userId, id)!!
        }
        if (input.kind == MarkKind.DESTAQUE) {
            val quote = input.quote?.takeIf { it.isNotBlank() }
            val start = input.startOffset
            val end = input.endOffset
            if (quote == null || input.color == null || start == null || end == null || start < 0 || end <= start) {
                throw RuleException("TRECHO_INVALIDO", "Selecione um trecho com texto para destacar.")
            }
            if (quote.length >
                MAX_QUOTE
            ) {
                throw RuleException("TRECHO_LONGO", "Destaque até $MAX_QUOTE caracteres por vez.")
            }
        }
        val highlight = input.kind == MarkKind.DESTAQUE
        db.insertInto(
            m,
        ).set(m.ID, id).set(m.USER_ID, userId).set(m.FILE_SHA256, item.file.sha256).set(m.PAGE, input.page)
            .set(m.KIND, input.kind.name).set(m.COLOR, if (highlight) input.color?.name else null)
            .set(m.QUOTE, if (highlight) input.quote else null)
            .set(m.PREFIX, if (highlight) input.prefix?.takeLast(MAX_CONTEXT) else null)
            .set(m.SUFFIX, if (highlight) input.suffix?.take(MAX_CONTEXT) else null)
            .set(m.START_OFFSET, if (highlight) input.startOffset else null)
            .set(m.END_OFFSET, if (highlight) input.endOffset else null)
            .set(m.NOTE, note).set(m.CREATED_AT, now()).set(m.UPDATED_AT, now()).execute()
        return view(userId, id)!!
    }

    fun delete(userId: String, id: String) {
        if (!remove(userId, id)) throw NotFoundException("MARCACAO_NAO_ENCONTRADA", "Esta marcação não existe.")
    }

    /** Falso quando já não havia o que apagar. */
    fun remove(userId: String, id: String): Boolean =
        db.deleteFrom(m).where(m.ID.eq(id), m.USER_ID.eq(userId)).execute() > 0

    @Transactional(readOnly = true)
    fun ofFile(userId: String, sha256: String): List<MarkView> = views(userId).filter { it.fileSha256 == sha256 }

    @Transactional(readOnly = true)
    fun counts(userId: String): Map<String, Int> = views(userId).groupingBy { it.fileSha256 }.eachCount()

    /** Todas as marcações da pessoa, com filtro por cor e busca no trecho e na nota (sem acento nem caixa). */
    @Transactional(readOnly = true)
    fun search(userId: String, query: String?, color: MarkColor?): List<MarkView> {
        val wanted = query?.let(QuestionText::normalize)?.takeIf { it.isNotEmpty() }
        return views(userId).filter { mark ->
            (color == null || mark.color == color) &&
                (
                    wanted == null ||
                        QuestionText.normalize("${mark.quote.orEmpty()} ${mark.note.orEmpty()}").contains(wanted)
                    )
        }
    }

    private fun view(userId: String, id: String): MarkView? = views(userId).firstOrNull { it.id == id }

    private fun views(userId: String): List<MarkView> = db.select(
        m.asterisk(),
        SOURCE.ID,
        SOURCE.TITLE,
    ).from(m).join(SOURCE_FILE).on(SOURCE_FILE.SHA256.eq(m.FILE_SHA256))
        .join(SOURCE).on(SOURCE.ID.eq(SOURCE_FILE.SOURCE_ID)).where(m.USER_ID.eq(userId))
        .orderBy(SOURCE.TITLE, m.PAGE, m.START_OFFSET, m.CREATED_AT).fetch { row ->
            val mark: PdfMarkRecord = row.into(m)
            MarkView(
                id = mark.id,
                sourceId = row[SOURCE.ID]!!,
                sourceTitle = row[SOURCE.TITLE]!!,
                fileSha256 = mark.fileSha256,
                page = mark.page,
                kind = MarkKind.valueOf(mark.kind),
                color = mark.color?.let(MarkColor::valueOf),
                quote = mark.quote,
                prefix = mark.prefix,
                suffix = mark.suffix,
                startOffset = mark.startOffset,
                endOffset = mark.endOffset,
                note = mark.note,
                updatedAt = mark.updatedAt,
            )
        }

    private fun now() = clock.instant().toDb()

    private companion object {
        const val MAX_NOTE = 2_000
        const val MAX_QUOTE = 2_000
        const val MAX_CONTEXT = 64
    }
}
