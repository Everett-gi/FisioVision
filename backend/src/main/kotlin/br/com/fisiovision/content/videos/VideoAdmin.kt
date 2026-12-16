package br.com.fisiovision.content.videos

import br.com.fisiovision.audit.AuditAction
import br.com.fisiovision.audit.AuditLog
import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.StructureName
import br.com.fisiovision.content.VideoChapter
import br.com.fisiovision.content.VideoItem
import br.com.fisiovision.content.VideoShelf
import br.com.fisiovision.content.VideoState
import br.com.fisiovision.content.VideoTrackInfo
import br.com.fisiovision.platform.files.FileVault
import br.com.fisiovision.platform.persistence.schema.tables.records.VideoRecord
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.SOURCE
import br.com.fisiovision.platform.persistence.schema.tables.references.TAXONOMY_NODE
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO_CHAPTER
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO_TRACK
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import org.jooq.Condition
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.nio.file.Files
import java.nio.file.Path
import java.time.Clock
import java.util.UUID

data class VideoForm(
    val title: String,
    val description: String?,
    val objective: String?,
    val taxonomyId: String?,
    val conceptId: String?,
    val origin: String?,
    val license: String?,
    val sourceId: String?,
    val pageStart: Int?,
    val pageEnd: Int?,
    val noSpeech: Boolean,
    val durationMs: Long?,
    val chapters: List<VideoChapter>,
)

data class VideoAdminView(val video: VideoItem, val problems: List<String>)

/**
 * Vídeos do dono. Vai ao ar só com arquivo, origem, licença ou autorização e legenda em português (ou a
 * marca de que não tem fala). O arquivo é conferido pelo começo: MP4 ou WebM de verdade, não só o nome.
 */
@Service
@Transactional
class VideoAdmin(
    private val db: DSLContext,
    private val vault: FileVault,
    private val audit: AuditLog,
    private val clock: Clock,
) : VideoShelf {
    private val v = VIDEO

    fun create(title: String, actorId: String): VideoAdminView {
        val id = UUID.randomUUID().toString()
        db.insertInto(v).set(v.ID, id).set(v.TITLE, title(title)).set(v.STATE, VideoState.RASCUNHO.name)
            .set(v.CREATED_AT, now()).set(v.CREATED_BY, actorId).set(v.UPDATED_AT, now()).execute()
        audit.record(AuditAction.VIDEO_CRIADO, actorId, id)
        return view(id)!!
    }

    fun update(id: String, form: VideoForm, actorId: String): VideoAdminView {
        require(id)
        if (form.taxonomyId != null && !db.fetchExists(TAXONOMY_NODE, TAXONOMY_NODE.ID.eq(form.taxonomyId))) {
            throw RuleException("TEMA_NAO_ENCONTRADO", "Este tema não existe.")
        }
        if (form.conceptId != null && !db.fetchExists(ANATOMY_CONCEPT, ANATOMY_CONCEPT.ID.eq(form.conceptId))) {
            throw RuleException("ESTRUTURA_NAO_ENCONTRADA", "Esta estrutura não existe no catálogo.")
        }
        if (form.sourceId != null) {
            if (!db.fetchExists(SOURCE, SOURCE.ID.eq(form.sourceId))) {
                throw RuleException("FONTE_DESCONHECIDA", "A fonte ${form.sourceId} não está no acervo.")
            }
            val start =
                form.pageStart ?: throw RuleException("PAGINA_INVALIDA", "Diga a página do material relacionado.")
            if (start < 1 || (form.pageEnd != null && form.pageEnd < start)) {
                throw RuleException(
                    "PAGINA_INVALIDA",
                    "Página inicial precisa ser 1 ou mais, e a final não pode vir antes dela.",
                )
            }
        }
        val chapters = form.chapters.map {
            VideoChapter(it.startMs.coerceAtLeast(0), it.title.trim().take(MAX_CHAPTER))
        }
            .filter { it.title.isNotEmpty() }.distinctBy { it.startMs }.sortedBy { it.startMs }.take(MAX_CHAPTERS)
        db.update(v).set(v.TITLE, title(form.title))
            .set(
                v.DESCRIPTION,
                form.description.clean(MAX_DESCRIPTION),
            ).set(v.OBJECTIVE, form.objective.clean(MAX_OBJECTIVE))
            .set(v.TAXONOMY_ID, form.taxonomyId).set(v.CONCEPT_ID, form.conceptId)
            .set(v.ORIGIN, form.origin.clean(MAX_ORIGIN)).set(v.LICENSE, form.license.clean(MAX_LICENSE))
            .set(v.SOURCE_ID, form.sourceId).set(v.PAGE_START, form.sourceId?.let { form.pageStart })
            .set(v.PAGE_END, form.sourceId?.let { form.pageEnd ?: form.pageStart })
            .set(v.NO_SPEECH, if (form.noSpeech) 1 else 0)
            .set(v.DURATION_MS, form.durationMs?.takeIf { it > 0 }?.toInt())
            .set(v.UPDATED_AT, now()).where(v.ID.eq(id)).execute()
        db.deleteFrom(VIDEO_CHAPTER).where(VIDEO_CHAPTER.VIDEO_ID.eq(id)).execute()
        chapters.forEach {
            db.insertInto(VIDEO_CHAPTER).set(VIDEO_CHAPTER.VIDEO_ID, id).set(VIDEO_CHAPTER.START_MS, it.startMs.toInt())
                .set(VIDEO_CHAPTER.TITLE, it.title).execute()
        }
        audit.record(AuditAction.VIDEO_EDITADO, actorId, id)
        return view(id)!!
    }

    /** Guarda o arquivo cifrado. O antigo sai do disco depois que o novo está guardado. */
    fun upload(id: String, file: Path, actorId: String): VideoAdminView {
        val old = require(id).storageId
        val mime = sniff(file) ?: throw RuleException("VIDEO_INVALIDO", "O arquivo não é um vídeo MP4 ou WebM.")
        val storage = vault.store(file)
        db.update(v).set(v.STORAGE_ID, storage).set(v.MIME, mime).set(v.BYTE_SIZE, Files.size(file).toInt())
            .set(v.DURATION_MS, null as Int?).set(v.UPDATED_AT, now()).where(v.ID.eq(id)).execute()
        old?.let(vault::delete)
        audit.record(AuditAction.VIDEO_ENVIADO, actorId, id)
        return view(id)!!
    }

    fun setTrack(id: String, lang: String, label: String, vtt: String, actorId: String): VideoAdminView {
        require(id)
        val text = vtt.replace("\r\n", "\n").trimStart('\uFEFF')
        if (!text.startsWith(
                "WEBVTT",
            )
        ) {
            throw RuleException("LEGENDA_INVALIDA", "A legenda precisa estar em WebVTT (começa com WEBVTT).")
        }
        if (text.length > MAX_VTT) throw RuleException("LEGENDA_GRANDE", "Legenda grande demais.")
        if (!LANG.matches(lang)) throw RuleException("IDIOMA_INVALIDO", "Idioma como pt-BR, en ou es.")
        val name = label.trim().take(MAX_LABEL)
        if (name.isEmpty()) throw RuleException("ROTULO_VAZIO", "Dê um nome à legenda.")
        db.insertInto(
            VIDEO_TRACK,
        ).set(VIDEO_TRACK.VIDEO_ID, id).set(VIDEO_TRACK.LANG, lang).set(VIDEO_TRACK.LABEL, name)
            .set(VIDEO_TRACK.VTT, text).onConflict(VIDEO_TRACK.VIDEO_ID, VIDEO_TRACK.LANG).doUpdate()
            .set(VIDEO_TRACK.LABEL, name).set(VIDEO_TRACK.VTT, text).execute()
        db.update(v).set(v.UPDATED_AT, now()).where(v.ID.eq(id)).execute()
        audit.record(AuditAction.VIDEO_EDITADO, actorId, id, detail = "legenda $lang")
        return view(id)!!
    }

    fun removeTrack(id: String, lang: String, actorId: String): VideoAdminView {
        require(id)
        db.deleteFrom(VIDEO_TRACK).where(VIDEO_TRACK.VIDEO_ID.eq(id), VIDEO_TRACK.LANG.eq(lang)).execute()
        audit.record(AuditAction.VIDEO_EDITADO, actorId, id, detail = "sem legenda $lang")
        return view(id)!!
    }

    fun publish(id: String, actorId: String): VideoAdminView {
        val view = view(id) ?: throw NotFoundException("VIDEO_NAO_ENCONTRADO", "Este vídeo não existe.")
        view.problems.firstOrNull()?.let { throw RuleException("VIDEO_INCOMPLETO", it) }
        db.update(v).set(v.STATE, VideoState.PUBLICADO.name).set(v.PUBLISHED_AT, now()).set(v.PUBLISHED_BY, actorId)
            .set(v.UPDATED_AT, now()).where(v.ID.eq(id)).execute()
        audit.record(AuditAction.VIDEO_PUBLICADO, actorId, id)
        return view(id)!!
    }

    fun archive(id: String, actorId: String) {
        require(id)
        db.update(v).set(v.STATE, VideoState.ARQUIVADO.name).set(v.UPDATED_AT, now()).where(v.ID.eq(id)).execute()
        audit.record(AuditAction.VIDEO_ARQUIVADO, actorId, id)
    }

    @Transactional(readOnly = true)
    fun list(): List<VideoAdminView> = items(DSL.trueCondition()).map { VideoAdminView(it, problems(it)) }

    @Transactional(readOnly = true)
    fun view(id: String): VideoAdminView? = items(v.ID.eq(id)).firstOrNull()?.let { VideoAdminView(it, problems(it)) }

    @Transactional(readOnly = true)
    override fun published(): List<VideoItem> = items(v.STATE.eq(VideoState.PUBLICADO.name))

    @Transactional(readOnly = true)
    override fun item(id: String, includeDrafts: Boolean): VideoItem? = items(
        v.ID.eq(id).and(if (includeDrafts) DSL.trueCondition() else v.STATE.eq(VideoState.PUBLICADO.name)),
    ).firstOrNull()

    @Transactional(readOnly = true)
    override fun track(id: String, lang: String, includeDrafts: Boolean): String? {
        item(id, includeDrafts) ?: return null
        return db.select(
            VIDEO_TRACK.VTT,
        ).from(VIDEO_TRACK).where(VIDEO_TRACK.VIDEO_ID.eq(id), VIDEO_TRACK.LANG.eq(lang))
            .fetchOne(VIDEO_TRACK.VTT)
    }

    private fun problems(video: VideoItem): List<String> = buildList {
        if (video.storageId == null) add("Envie o arquivo do vídeo.")
        if (video.origin.isNullOrBlank()) add("Diga a origem: quem gravou ou de onde veio.")
        if (video.license.isNullOrBlank()) add("Diga a licença ou a autorização de uso.")
        if (!video.noSpeech && video.tracks.none { it.lang.startsWith("pt") }) {
            add("Envie a legenda em português, ou marque que o vídeo não tem fala.")
        }
    }

    private fun items(condition: Condition): List<VideoItem> {
        val rows = db.selectFrom(v).where(condition).orderBy(v.PUBLISHED_AT.desc().nullsFirst(), v.TITLE).fetch()
        if (rows.isEmpty()) return emptyList()
        val ids = rows.map { it.id }
        val tracks = db.select(VIDEO_TRACK.VIDEO_ID, VIDEO_TRACK.LANG, VIDEO_TRACK.LABEL).from(VIDEO_TRACK)
            .where(VIDEO_TRACK.VIDEO_ID.`in`(ids)).orderBy(VIDEO_TRACK.LANG).fetch()
            .groupBy({ it[VIDEO_TRACK.VIDEO_ID]!! }) { VideoTrackInfo(it[VIDEO_TRACK.LANG]!!, it[VIDEO_TRACK.LABEL]!!) }
        val chapters = db.selectFrom(
            VIDEO_CHAPTER,
        ).where(VIDEO_CHAPTER.VIDEO_ID.`in`(ids)).orderBy(VIDEO_CHAPTER.START_MS)
            .fetch().groupBy({ it.videoId }) { VideoChapter(it.startMs.toLong(), it.title) }
        val sources = db.select(SOURCE.ID, SOURCE.TITLE).from(SOURCE).where(
            SOURCE.ID.`in`(
                rows.mapNotNull {
                    it.sourceId
                },
            ),
        )
            .fetchMap(SOURCE.ID, SOURCE.TITLE)
        val names = db.select(
            ANATOMY_CONCEPT.ID,
            ANATOMY_CONCEPT.NAME_PT,
            ANATOMY_CONCEPT.NAME_LA,
            ANATOMY_CONCEPT.NAME_EN,
            ANATOMY_CONCEPT.REGION_ID,
        )
            .from(ANATOMY_CONCEPT).where(ANATOMY_CONCEPT.ID.`in`(rows.mapNotNull { it.conceptId })).fetch()
            .associateBy { it[ANATOMY_CONCEPT.ID]!! }
        val parents = db.select(TAXONOMY_NODE.ID, TAXONOMY_NODE.PARENT_ID).from(TAXONOMY_NODE).fetch()
            .associate { it[TAXONOMY_NODE.ID]!! to it[TAXONOMY_NODE.PARENT_ID] }
        return rows.map { row -> toItem(row, tracks, chapters, sources, names, parents) }
    }

    private fun toItem(
        row: VideoRecord,
        tracks: Map<String, List<VideoTrackInfo>>,
        chapters: Map<String, List<VideoChapter>>,
        sources: Map<String?, String?>,
        names: Map<String, org.jooq.Record5<String?, String?, String?, String?, String?>>,
        parents: Map<String, String?>,
    ): VideoItem {
        val concept = row.conceptId?.let { names[it] }
        val node = row.taxonomyId ?: concept?.get(ANATOMY_CONCEPT.REGION_ID)
        val chain = if (node == null) emptyList() else generateSequence(node) { parents[it] }.take(MAX_DEPTH).toList()
        return VideoItem(
            id = row.id,
            title = row.title,
            description = row.description,
            objective = row.objective,
            regionId = chain.lastOrNull(),
            topicIds = chain.dropLast(1),
            taxonomyId = row.taxonomyId,
            conceptId = row.conceptId,
            structure = concept?.let {
                when {
                    it.value2() != null -> StructureName(it.value2()!!, "pt-BR")
                    it.value3() != null -> StructureName(it.value3()!!, "la")
                    else -> StructureName(it.value4() ?: row.conceptId!!, "en")
                }
            },
            origin = row.origin,
            license = row.license,
            source = row.sourceId?.let {
                CardSource(
                    it,
                    sources[it] ?: it,
                    row.pageStart!!,
                    row.pageEnd ?: row.pageStart!!,
                )
            },
            mime = row.mime,
            byteSize = row.byteSize?.toLong(),
            durationMs = row.durationMs?.toLong(),
            noSpeech = row.noSpeech == 1,
            tracks = tracks[row.id].orEmpty(),
            chapters = chapters[row.id].orEmpty(),
            state = VideoState.valueOf(row.state),
            publishedAt = row.publishedAt,
            storageId = row.storageId,
        )
    }

    /** MP4 tem `ftyp` no quarto byte; WebM começa com o cabeçalho EBML. */
    private fun sniff(file: Path): String? {
        val head = Files.newInputStream(file).use { it.readNBytes(HEAD) }
        if (head.size >= 8 && String(head, 4, 4, Charsets.ISO_8859_1) == "ftyp") return "video/mp4"
        if (head.size >= 4 && head[0] == 0x1A.toByte() && head[1] == 0x45.toByte() && head[2] == 0xDF.toByte() &&
            head[3] == 0xA3.toByte()
        ) {
            return "video/webm"
        }
        return null
    }

    private fun require(id: String): VideoRecord = db.selectFrom(v).where(v.ID.eq(id)).fetchOne()
        ?: throw NotFoundException("VIDEO_NAO_ENCONTRADO", "Este vídeo não existe.")

    private fun title(title: String): String =
        title.trim().take(MAX_TITLE).ifEmpty { throw RuleException("TITULO_VAZIO", "Dê um título ao vídeo.") }

    private fun String?.clean(max: Int) = this?.trim()?.take(max)?.ifEmpty { null }

    private fun now() = clock.instant().toDb()

    private companion object {
        val LANG = Regex("^[a-z]{2,3}(-[A-Z]{2})?$")
        const val HEAD = 16
        const val MAX_TITLE = 200
        const val MAX_DESCRIPTION = 2_000
        const val MAX_OBJECTIVE = 1_000
        const val MAX_ORIGIN = 500
        const val MAX_LICENSE = 300
        const val MAX_LABEL = 60
        const val MAX_CHAPTER = 120
        const val MAX_CHAPTERS = 100
        const val MAX_VTT = 500_000
        const val MAX_DEPTH = 10
    }
}
