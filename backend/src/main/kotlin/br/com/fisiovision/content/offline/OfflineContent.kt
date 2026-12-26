package br.com.fisiovision.content.offline

import br.com.fisiovision.content.BankQuestion
import br.com.fisiovision.content.ClinicalExtras
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.EducationalNotice
import br.com.fisiovision.content.PublishedClinical
import br.com.fisiovision.content.QuestionBank
import br.com.fisiovision.content.QuestionFilter
import br.com.fisiovision.content.QuizPlan
import br.com.fisiovision.content.StudyCard
import br.com.fisiovision.content.StudyCards
import br.com.fisiovision.content.diagrams.DiagramService
import br.com.fisiovision.content.diagrams.PublishedDiagram
import br.com.fisiovision.content.editorial.ContentKind
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.content.editorial.PublishedView
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.RateLimiter
import io.swagger.v3.oas.annotations.media.Content
import io.swagger.v3.oas.annotations.media.Schema
import io.swagger.v3.oas.annotations.responses.ApiResponse
import org.jooq.DSLContext
import org.springframework.http.CacheControl
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController
import tools.jackson.databind.json.JsonMapper
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.util.HexFormat

/** Caso ou protocolo com os vínculos já resolvidos, porque sem internet não há a quem perguntar. */
data class PackedClinical(val item: PublishedClinical, val extras: ClinicalExtras)

/**
 * Tudo o que está no ar, para o aparelho ler e corrigir sem internet (ADR-0021). O gabarito vai junto: quem corrige
 * sem internet é o próprio aparelho. Nada daqui é de uma pessoa, e rascunho nunca entra.
 */
data class ContentPack(
    val fichas: List<PublishedView>,
    val cards: List<StudyCard>,
    val questions: List<BankQuestion>,
    val quizzes: List<QuizPlan>,
    val diagrams: List<PublishedDiagram>,
    val clinical: List<PackedClinical>,
    val notices: Map<ClinicalKind, String>,
)

/** O pacote já em JSON. [version] é o SHA-256 dele: o aparelho só baixa de novo quando muda. */
class PackedContent(internal val stamp: String, val version: String, val bytes: ByteArray)

@Service
class OfflineContentService(
    private val db: DSLContext,
    private val json: JsonMapper,
    private val fichas: EditorialStore,
    private val cards: StudyCards,
    private val questions: QuestionBank,
    private val diagrams: DiagramService,
    private val shelf: ClinicalShelf,
) {
    // Igual para todo mundo: monta uma vez e guarda até alguém publicar, mudar ou arquivar alguma coisa.
    @Volatile private var last: PackedContent? = null

    @Transactional(readOnly = true)
    fun current(): PackedContent {
        val stamp = stamp()
        last?.takeIf { it.stamp == stamp }?.let { return it }
        val bytes = json.writeValueAsBytes(build())
        val version = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes))
        return PackedContent(stamp, version, bytes).also { last = it }
    }

    private fun build() = ContentPack(
        fichas = fichas.publishedInFull(ContentKind.FICHA_ANATOMICA),
        cards = cards.published(),
        questions = questions.published(QuestionFilter()),
        quizzes = questions.publishedQuizzes(),
        diagrams = diagrams.published(),
        clinical = ClinicalKind.entries.flatMap(shelf::published).map { PackedClinical(it, shelf.extras(it)) },
        notices = ClinicalKind.entries.associateWith(EducationalNotice::of),
    )

    /** Muda quando muda algo que sai no pacote. Barato: só conta linhas e olha datas. */
    private fun stamp(): String = TABLES.joinToString("|") { (table, column) ->
        db.fetchValue(
            "select group_concat(x, ',') from " +
                "(select state || ':' || count(*) || ':' || max($column) as x from $table group by state order by state)",
        )?.toString().orEmpty()
    } + "|" + db.fetchValue("select count(*) || ':' || total(length(title)) from source")

    private companion object {
        val TABLES = listOf(
            "content_version" to "updated_at",
            "flashcard" to "updated_at",
            "question_version" to "updated_at",
            "quiz" to "updated_at",
            "diagram_version" to "updated_at",
            "clinical_version" to "updated_at",
            "video" to "updated_at",
        )
    }
}

/** Pede conta, como os protocolos e as questões que vão dentro. */
@RestController
@RequestMapping("/api/v1/offline")
class OfflineContentController(private val content: OfflineContentService, clock: Clock) {
    // São alguns megas por vez, e quem já tem recebe só um 304: sobra para quem troca de aparelho, e falta para abuso.
    private val downloads = RateLimiter(DOWNLOADS_PER_HOUR, Duration.ofHours(1), clock)

    @ApiResponse(responseCode = "200", content = [Content(schema = Schema(implementation = ContentPack::class))])
    @GetMapping("/content", produces = [MediaType.APPLICATION_JSON_VALUE])
    fun content(
        user: CurrentUser,
        @RequestHeader(HttpHeaders.IF_NONE_MATCH, required = false) known: String?,
    ): ResponseEntity<ByteArray> {
        val pack = content.current()
        val tag = "\"${pack.version}\""
        // O Caddy comprime a resposta e marca a etiqueta como fraca (W/) ou com sufixo: vale o miolo.
        val same = known != null && pack.version in known
        val answer = ResponseEntity.status(if (same) HttpStatus.NOT_MODIFIED else HttpStatus.OK)
            .eTag(tag).cacheControl(CacheControl.noStore())
        if (same) return answer.build()
        downloads.hit(user.id)
        return answer.body(pack.bytes)
    }

    private companion object {
        const val DOWNLOADS_PER_HOUR = 30
    }
}
