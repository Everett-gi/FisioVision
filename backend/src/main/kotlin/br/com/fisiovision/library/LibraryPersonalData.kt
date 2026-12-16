package br.com.fisiovision.library

import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.persistence.schema.tables.references.PDF_MARK
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO_NOTE
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO_PROGRESS
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** Destaques e marcadores de PDF entram na exportação da LGPD e saem junto com a conta (cascata). */
@Component
class LibraryPersonalData(private val db: DSLContext) : PersonalData {
    override val tables = setOf("pdf_mark", "video_progress", "video_note")

    @Transactional(readOnly = true)
    override fun export(userId: String): Map<String, Any?> = mapOf(
        "marcacoesPdf" to db.select(
            PDF_MARK.FILE_SHA256,
            PDF_MARK.PAGE,
            PDF_MARK.KIND,
            PDF_MARK.COLOR,
            PDF_MARK.QUOTE,
            PDF_MARK.NOTE,
            PDF_MARK.CREATED_AT,
            PDF_MARK.UPDATED_AT,
        ).from(PDF_MARK).where(PDF_MARK.USER_ID.eq(userId)).orderBy(PDF_MARK.CREATED_AT).fetchMaps(),
        "videos" to mapOf(
            "progresso" to db.select(
                VIDEO_PROGRESS.VIDEO_ID,
                VIDEO_PROGRESS.POSITION_MS,
                VIDEO_PROGRESS.COMPLETED,
                VIDEO_PROGRESS.FAVORITE,
                VIDEO_PROGRESS.UPDATED_AT,
            ).from(VIDEO_PROGRESS).where(VIDEO_PROGRESS.USER_ID.eq(userId)).fetchMaps(),
            "notas" to
                db.select(
                    VIDEO_NOTE.VIDEO_ID,
                    VIDEO_NOTE.AT_MS,
                    VIDEO_NOTE.TEXT,
                    VIDEO_NOTE.CREATED_AT,
                    VIDEO_NOTE.UPDATED_AT,
                )
                    .from(VIDEO_NOTE).where(VIDEO_NOTE.USER_ID.eq(userId)).orderBy(VIDEO_NOTE.CREATED_AT).fetchMaps(),
        ),
    )
}
