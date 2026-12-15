package br.com.fisiovision.identity

import br.com.fisiovision.platform.persistence.schema.tables.references.USER_ACCOUNT
import org.jooq.DSLContext
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.time.DateTimeException
import java.time.ZoneId

/** Fuso horário escolhido por cada pessoa na conta. Os outros módulos leem por aqui. */
@Service
class UserZones(private val db: DSLContext) {
    @Transactional(readOnly = true)
    fun of(userId: String): ZoneId {
        val zone = db.select(USER_ACCOUNT.TIMEZONE).from(USER_ACCOUNT).where(USER_ACCOUNT.ID.eq(userId))
            .fetchOne(USER_ACCOUNT.TIMEZONE) ?: return DEFAULT
        return try {
            ZoneId.of(zone)
        } catch (_: DateTimeException) {
            DEFAULT
        }
    }

    companion object {
        val DEFAULT: ZoneId = ZoneId.of("America/Sao_Paulo")
    }
}
