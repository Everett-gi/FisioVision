package br.com.fisiovision.content.editorial

enum class ContentKind(val fields: List<String>) {
    /** Origem, inserção, ação e inervação de uma estrutura, como a fonte descreve. */
    FICHA_ANATOMICA(listOf("origem", "insercao", "acao", "inervacao", "observacao")),
}

enum class VersionState { RASCUNHO, EM_REVISAO, APROVADO, PUBLICADO, ARQUIVADO }

enum class VersionOrigin { MANUAL, EXTRACAO }

data class Reference(val field: String, val sourceId: String, val pageStart: Int, val pageEnd: Int)

data class Draft(val fields: Map<String, String>, val references: List<Reference>)

data class VersionView(
    val number: Int,
    val state: VersionState,
    val origin: VersionOrigin,
    val fields: Map<String, String>,
    val references: List<Reference>,
    val authorName: String?,
    val updatedAt: String,
    val submittedAt: String?,
    val reviewerName: String?,
    val reviewedAt: String?,
    val reviewNote: String?,
    val publishedAt: String?,
)

data class ItemView(
    val id: String,
    val kind: ContentKind,
    val conceptId: String?,
    val conceptName: String?,
    val archived: Boolean,
    /** A versão em trabalho (rascunho, em revisão ou aprovada), se houver. */
    val open: VersionView?,
    val published: VersionView?,
)

data class ItemSummary(
    val id: String,
    val kind: ContentKind,
    val conceptId: String?,
    val conceptName: String?,
    val state: VersionState?,
    val origin: VersionOrigin?,
    val number: Int?,
    val publishedNumber: Int?,
    val updatedAt: String?,
    val archived: Boolean,
)

/** O que o aluno vê: só versão publicada, sem nome de quem escreveu ou revisou. */
data class PublishedView(
    val conceptId: String,
    val number: Int,
    val publishedAt: String,
    val fields: Map<String, String>,
    val references: List<Reference>,
)
