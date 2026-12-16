package br.com.fisiovision.library

import br.com.fisiovision.platform.PersonalData
import br.com.fisiovision.platform.persistence.schema.tables.references.PDF_MARK
import org.jooq.DSLContext
import org.springframework.stereotype.Component
import org.springframework.transaction.annotation.Transactional

/** Destaques e marcadores de PDF entram na exportação da LGPD e saem junto com a conta (cascata). */
@Component
class LibraryPersonalData(private val db: DSLContext) : PersonalData {
    override val tables = setOf("pdf_mark")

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
    )
}
