package br.com.fisiovision.content.shipped

import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.SHIPPED_DRAFT
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import org.jooq.DSLContext
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Component
import org.springframework.transaction.support.TransactionTemplate
import java.io.File
import java.security.MessageDigest
import java.time.Clock
import java.time.LocalDate
import java.util.HexFormat

/**
 * O que vem com o app em `content/` entra como rascunho, uma vez só. Depois disso vale o que o dono editou
 * na tela, e o que ele descartou não volta.
 */
@Component
class ShippedDrafts(
    private val db: DSLContext,
    private val properties: FisioVisionProperties,
    private val transactions: TransactionTemplate,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(javaClass)
    private val s = SHIPPED_DRAFT

    fun files(folder: String): List<File> = if (properties.contentDrafts) {
        properties.contentDir.resolve(folder).toFile().listFiles { it.extension == "json" }.orEmpty().sorted()
    } else {
        emptyList()
    }

    /** Um arquivo solto de `content/`, se existir. */
    fun file(name: String): File? = if (properties.contentDrafts) {
        properties.contentDir.resolve(name).toFile().takeIf { it.isFile }
    } else {
        null
    }

    /**
     * Chama [add] para cada item que ainda não entrou, cada um na sua transação. Quando [add] devolve falso,
     * o lugar está ocupado e o item tenta de novo na próxima subida. Item recusado por uma regra vira aviso
     * no log: um rascunho com defeito não pode deixar o site fora do ar.
     */
    fun <T> importOnce(kind: String, items: List<T>, id: (T) -> String, add: (T) -> Boolean): Int {
        val known = known(kind)
        return items.filter { id(it) !in known }.count { item ->
            guarded(kind, id(item)) { add(item).also { if (it) remember(kind, id(item)) } }
        }
    }

    /** Chama [update] para cada item que já entrou. Quem decide se o arquivo novo pode entrar é ele. */
    fun <T> refresh(kind: String, items: List<T>, id: (T) -> String, update: (T) -> Boolean): Int {
        val known = known(kind)
        return items.filter { id(it) in known }.count { item -> guarded(kind, id(item)) { update(item) } }
    }

    private fun known(kind: String): Set<String?> = db.select(s.ID).from(s).where(s.KIND.eq(kind)).fetchSet(s.ID)

    private fun guarded(kind: String, id: String, work: () -> Boolean): Boolean = try {
        transactions.execute { work() }
    } catch (e: ApiException) {
        log.warn("{} {} não entrou: {}", kind, id, e.message)
        false
    }

    private fun remember(kind: String, id: String) {
        db.insertInto(s).set(s.KIND, kind).set(s.ID, id).set(s.IMPORTED_AT, clock.instant().toDb()).execute()
    }
}

/** A conferência feita por IA de um arquivo: o dia e a impressão digital do texto que ela leu. */
data class AiCheck(val date: LocalDate, val sha256: String) {
    /** O dia da conferência, se foi mesmo este texto. Fim de linha do Unix: o arquivo vale no Windows e no Linux. */
    fun dayFor(text: String): LocalDate? = date.takeIf {
        val digest = MessageDigest.getInstance("SHA-256").digest(text.replace("\r\n", "\n").toByteArray())
        sha256 == HexFormat.of().formatHex(digest)
    }
}

/** Fonte e página nos arquivos de `content/`. Sem [to], é uma página só. */
data class ShippedRef(val source: String, val page: Int, val to: Int = page)
