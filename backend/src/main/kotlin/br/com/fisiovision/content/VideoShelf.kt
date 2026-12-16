package br.com.fisiovision.content

data class VideoTrackInfo(val lang: String, val label: String)

data class VideoChapter(val startMs: Long, val title: String)

enum class VideoState { RASCUNHO, PUBLICADO, ARQUIVADO }

/** Um vídeo com tudo que a tela mostra. `storageId` abre o arquivo cifrado; não sai na API. */
data class VideoItem(
    val id: String,
    val title: String,
    val description: String?,
    val objective: String?,
    val regionId: String?,
    val topicIds: List<String>,
    val taxonomyId: String?,
    val conceptId: String?,
    val structure: StructureName?,
    val origin: String?,
    val license: String?,
    val source: CardSource?,
    val mime: String?,
    val byteSize: Long?,
    val durationMs: Long?,
    val noSpeech: Boolean,
    val tracks: List<VideoTrackInfo>,
    val chapters: List<VideoChapter>,
    val state: VideoState,
    val publishedAt: String?,
    val storageId: String?,
)

/** O que a biblioteca lê dos vídeos: publicados; rascunho só para o dono conferir. */
interface VideoShelf {
    fun published(): List<VideoItem>

    fun item(id: String, includeDrafts: Boolean): VideoItem?

    fun track(id: String, lang: String, includeDrafts: Boolean): String?
}
