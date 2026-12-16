package br.com.fisiovision.content.videos

import br.com.fisiovision.content.VideoChapter
import br.com.fisiovision.identity.CurrentUser
import br.com.fisiovision.platform.web.NotFoundException
import br.com.fisiovision.platform.web.RuleException
import jakarta.validation.Valid
import jakarta.validation.constraints.Min
import jakarta.validation.constraints.Size
import org.springframework.http.HttpStatus
import org.springframework.http.MediaType
import org.springframework.security.access.prepost.PreAuthorize
import org.springframework.web.bind.annotation.DeleteMapping
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestPart
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController
import org.springframework.web.multipart.MultipartFile
import java.nio.file.Files

data class NewVideo(@field:Size(max = 300) val title: String)

data class VideoFormRequest(
    @field:Size(max = 300) val title: String,
    @field:Size(max = 3_000) val description: String?,
    @field:Size(max = 2_000) val objective: String?,
    @field:Size(max = 200) val taxonomyId: String?,
    @field:Size(max = 200) val conceptId: String?,
    @field:Size(max = 1_000) val origin: String?,
    @field:Size(max = 600) val license: String?,
    @field:Size(max = 60) val sourceId: String?,
    @field:Min(1) val pageStart: Int?,
    @field:Min(1) val pageEnd: Int?,
    val noSpeech: Boolean,
    @field:Min(1) val durationMs: Long?,
    @field:Size(max = 200) val chapters: List<VideoChapter>,
)

data class TrackRequest(@field:Size(max = 100) val label: String, @field:Size(max = 600_000) val vtt: String)

/** Cadastro de vídeos, só pelo dono do app. */
@RestController
@RequestMapping("/api/v1/admin/videos")
class VideoAdminController(private val videos: VideoAdmin) {
    @GetMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun list(): List<VideoAdminView> = videos.list()

    @GetMapping("/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun video(@PathVariable id: String): VideoAdminView =
        videos.view(id) ?: throw NotFoundException("VIDEO_NAO_ENCONTRADO", "Este vídeo não existe.")

    @PostMapping
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.CREATED)
    fun create(user: CurrentUser, @Valid @RequestBody body: NewVideo): VideoAdminView =
        videos.create(body.title, user.id)

    @PutMapping("/{id}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun update(
        user: CurrentUser,
        @PathVariable id: String,
        @Valid @RequestBody body: VideoFormRequest,
    ): VideoAdminView = videos.update(
        id,
        VideoForm(
            body.title, body.description, body.objective, body.taxonomyId, body.conceptId, body.origin, body.license,
            body.sourceId, body.pageStart, body.pageEnd, body.noSpeech, body.durationMs, body.chapters,
        ),
        user.id,
    )

    @PostMapping("/{id}/file", consumes = [MediaType.MULTIPART_FORM_DATA_VALUE])
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun upload(user: CurrentUser, @PathVariable id: String, @RequestPart("file") file: MultipartFile): VideoAdminView {
        if (file.isEmpty) throw RuleException("ARQUIVO_VAZIO", "O arquivo veio vazio.")
        val temp = Files.createTempFile("video-", ".bin")
        try {
            file.transferTo(temp)
            return videos.upload(id, temp, user.id)
        } finally {
            Files.deleteIfExists(temp)
        }
    }

    @PutMapping("/{id}/tracks/{lang}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun track(
        user: CurrentUser,
        @PathVariable id: String,
        @PathVariable lang: String,
        @Valid @RequestBody body: TrackRequest,
    ): VideoAdminView = videos.setTrack(id, lang, body.label, body.vtt, user.id)

    @DeleteMapping("/{id}/tracks/{lang}")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun removeTrack(user: CurrentUser, @PathVariable id: String, @PathVariable lang: String): VideoAdminView =
        videos.removeTrack(id, lang, user.id)

    @PostMapping("/{id}/publish")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    fun publish(user: CurrentUser, @PathVariable id: String): VideoAdminView = videos.publish(id, user.id)

    @PostMapping("/{id}/archive")
    @PreAuthorize("hasAuthority('conteudo:publicar')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    fun archive(user: CurrentUser, @PathVariable id: String) = videos.archive(id, user.id)
}
