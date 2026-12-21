package br.com.fisiovision.library

import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.StructureName
import br.com.fisiovision.content.VideoChapter
import br.com.fisiovision.content.VideoItem
import br.com.fisiovision.content.VideoShelf
import br.com.fisiovision.content.VideoTrackInfo
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.files.FileVault
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO_NOTE
import br.com.fisiovision.platform.persistence.schema.tables.references.VIDEO_PROGRESS
import br.com.fisiovision.platform.toDb
import br.com.fisiovision.platform.web.ApiException
import br.com.fisiovision.platform.web.NotFoundException
import jakarta.validation.Valid
import jakarta.validation.constraints.Max
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.NotBlank
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.jooq.DSLContext
import org.jooq.impl.DSL
import org.springframework.core.io.InputStreamResource
import org.springframework.http.HttpHeaders
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.http.ResponseEntity
import org.springframework.security.core.context.SecurityContextHolder
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestHeader
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import java.time.Clock

private const val DAY_MS = 86_400_000L

data class VideoNote(val id: String, val atMs: Long, val text: String, val updatedAt: String)

data class VideoSummary(
    val id: String,
    val title: String,
    val description: String?,
    val regionId: String?,
    val structure: StructureName?,
    val durationMs: Long?,
    val noSpeech: Boolean,
    val positionMs: Long,
    val completed: Boolean,
    val favorite: Boolean,
)

/** O vídeo como quem estuda vê: sem identificador de arquivo, com o progresso e as notas da pessoa. */
data class VideoView(
    val id: String,
    val title: String,
    val description: String?,
    val objective: String?,
    val regionId: String?,
    val conceptId: String?,
    val structure: StructureName?,
    val origin: String?,
    val license: String?,
    val source: CardSource?,
    val mime: String?,
    val durationMs: Long?,
    val noSpeech: Boolean,
    val tracks: List<VideoTrackInfo>,
    val chapters: List<VideoChapter>,
    val published: Boolean,
    val positionMs: Long,
    val completed: Boolean,
    val favorite: Boolean,
    val notes: List<VideoNote>,
)

data class ProgressRequest(@field:Min(0) @field:Max(DAY_MS) val positionMs: Long, val completed: Boolean?)

data class FavoriteRequest(val favorite: Boolean)

data class NoteRequest(
    @field:Min(0) @field:Max(DAY_MS) val atMs: Long,
    @field:NotBlank @field:Size(max = 2_000) val text: String,
)

/** De onde cada pessoa parou, favoritos e notas por momento do vídeo. */
@Service
@Transactional
class VideoProgress(private val db: DSLContext, private val clock: Clock) {
    private val p = VIDEO_PROGRESS
    private val n = VIDEO_NOTE

    fun save(userId: String, videoId: String, positionMs: Long?, completed: Boolean?, favorite: Boolean?) {
        val now = clock.instant().toDb()
        db.insertInto(p).set(p.USER_ID, userId).set(p.VIDEO_ID, videoId).set(p.POSITION_MS, (positionMs ?: 0).toInt())
            .set(p.COMPLETED, if (completed == true) 1 else 0).set(p.FAVORITE, if (favorite == true) 1 else 0)
            .set(p.UPDATED_AT, now)
            .onConflict(p.USER_ID, p.VIDEO_ID).doUpdate()
            .set(p.POSITION_MS, positionMs?.let { DSL.value(it.toInt()) } ?: p.POSITION_MS)
            .set(p.COMPLETED, completed?.let { DSL.value(if (it) 1 else 0) } ?: p.COMPLETED)
            .set(p.FAVORITE, favorite?.let { DSL.value(if (it) 1 else 0) } ?: p.FAVORITE)
            .set(p.UPDATED_AT, now).execute()
    }

    @Transactional(readOnly = true)
    fun of(userId: String): Map<String, Triple<Long, Boolean, Boolean>> =
        db.selectFrom(p).where(p.USER_ID.eq(userId)).fetch()
            .associate { it.videoId to Triple((it.positionMs ?: 0).toLong(), it.completed == 1, it.favorite == 1) }

    fun note(userId: String, videoId: String, id: String, atMs: Long, text: String): VideoNote {
        val now = clock.instant().toDb()
        val existing = db.selectFrom(n).where(n.ID.eq(id)).fetchOne()
        if (existing != null) {
            if (existing.userId != userId || existing.videoId != videoId) {
                throw ApiException(HttpStatus.CONFLICT, "NOTA_EXISTE", "Este identificador de nota já foi usado.")
            }
            db.update(n).set(n.AT_MS, atMs.toInt()).set(n.TEXT, text.trim()).set(n.UPDATED_AT, now)
                .where(n.ID.eq(id)).execute()
        } else {
            db.insertInto(n).set(n.ID, id).set(n.USER_ID, userId).set(n.VIDEO_ID, videoId).set(n.AT_MS, atMs.toInt())
                .set(n.TEXT, text.trim()).set(n.CREATED_AT, now).set(n.UPDATED_AT, now).execute()
        }
        return notes(userId, videoId).first { it.id == id }
    }

    fun deleteNote(userId: String, id: String) {
        if (db.deleteFrom(n).where(n.ID.eq(id), n.USER_ID.eq(userId)).execute() == 0) {
            throw NotFoundException("NOTA_NAO_ENCONTRADA", "Esta nota não existe.")
        }
    }

    @Transactional(readOnly = true)
    fun notes(userId: String, videoId: String): List<VideoNote> =
        db.selectFrom(n).where(n.USER_ID.eq(userId), n.VIDEO_ID.eq(videoId)).orderBy(n.AT_MS, n.CREATED_AT)
            .fetch { VideoNote(it.id, it.atMs.toLong(), it.text, it.updatedAt) }
}

/**
 * Vídeos de quem está logado. O arquivo sai decifrado só por aqui, com sessão; rascunho só para o dono.
 * Vídeo fora do ar responde como se não existisse.
 */
@RestController
@RequestMapping("/api/v1/videos")
class VideoController(
    private val shelf: VideoShelf,
    private val vault: FileVault,
    private val progress: VideoProgress,
) {
    @GetMapping
    fun list(user: CurrentUser): List<VideoSummary> {
        val mine = progress.of(user.id)
        return shelf.published().map {
            val (position, completed, favorite) = mine[it.id] ?: Triple(0L, false, false)
            VideoSummary(
                it.id, it.title, it.description, it.regionId, it.structure, it.durationMs, it.noSpeech, position,
                completed, favorite,
            )
        }
    }

    @GetMapping("/{id}")
    fun video(user: CurrentUser, @PathVariable id: String): VideoView {
        val video = visible(id)
        val (position, completed, favorite) = progress.of(user.id)[id] ?: Triple(0L, false, false)
        return VideoView(
            video.id, video.title, video.description, video.objective, video.regionId, video.conceptId, video.structure,
            video.origin, video.license, video.source, video.mime, video.durationMs, video.noSpeech, video.tracks,
            video.chapters, video.state.name == "PUBLICADO", position, completed, favorite, progress.notes(user.id, id),
        )
    }

    @GetMapping("/{id}/file")
    fun file(
        user: CurrentUser,
        @PathVariable id: String,
        @RequestHeader(HttpHeaders.RANGE, required = false) range: String?,
    ): ResponseEntity<InputStreamResource> {
        val video = visible(id)
        val storage = video.storageId
            ?: throw NotFoundException("VIDEO_SEM_ARQUIVO", "Este vídeo ainda não tem arquivo.")
        val type = MediaType.parseMediaType(video.mime ?: "video/mp4")
        return Ranges.serve(vault, storage, type, "${video.id}.${type.subtype}", range)
    }

    @GetMapping("/{id}/tracks/{lang}", produces = ["text/vtt;charset=UTF-8"])
    fun track(user: CurrentUser, @PathVariable id: String, @PathVariable lang: String): ResponseEntity<String> {
        val vtt = shelf.track(id, lang, owner())
            ?: throw NotFoundException("LEGENDA_NAO_ENCONTRADA", "Esta legenda não existe.")
        return ResponseEntity.ok().header(HttpHeaders.CACHE_CONTROL, "private, no-store").body(vtt)
    }

    @PutMapping("/{id}/progress")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun progress(user: CurrentUser, @PathVariable id: String, @Valid @RequestBody body: ProgressRequest) {
        visible(id)
        progress.save(user.id, id, body.positionMs, body.completed, null)
    }

    @PutMapping("/{id}/favorite")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun favorite(user: CurrentUser, @PathVariable id: String, @RequestBody body: FavoriteRequest) {
        visible(id)
        progress.save(user.id, id, null, null, body.favorite)
    }

    @PutMapping("/{id}/notes/{noteId}")
    fun note(
        user: CurrentUser,
        @PathVariable id: String,
        @PathVariable @Pattern(regexp = "^[A-Za-z0-9-]{8,64}$") noteId: String,
        @Valid @RequestBody body: NoteRequest,
    ): VideoNote {
        visible(id)
        return progress.note(user.id, id, noteId, body.atMs, body.text)
    }

    @DeleteMapping("/{id}/notes/{noteId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun deleteNote(user: CurrentUser, @PathVariable id: String, @PathVariable noteId: String) =
        progress.deleteNote(user.id, noteId)

    private fun visible(id: String): VideoItem = shelf.item(id, owner())
        ?: throw NotFoundException("VIDEO_NAO_ENCONTRADO", "Este vídeo não está disponível.")

    private fun owner() = SecurityContextHolder.getContext().authentication?.authorities.orEmpty()
        .any { it.authority == "conteudo:publicar" }
}
