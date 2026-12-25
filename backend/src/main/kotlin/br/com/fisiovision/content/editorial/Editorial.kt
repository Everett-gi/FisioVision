package br.com.fisiovision.content.editorial

import java.time.LocalDate

enum class ContentKind {
    /** O que as fontes dizem de uma estrutura, nos campos do tipo dela. */
    FICHA_ANATOMICA,
}

/** Tipo da estrutura e os campos que a ficha dela tem, na ordem em que se estuda (ADR-0019). */
enum class FichaType(vararg fields: String) {
    MUSCULO("origem", "insercao", "acao", "inervacao", "observacao"),
    NERVO("pratica", "sai", "passa", "move", "sente", "lesao"),
    CENTRAL("pratica", "onde", "ligacoes", "funcao", "lesao"),
    ARTERIA("pratica", "vem", "passa", "ramos", "irriga"),
    VEIA("pratica", "vem", "passa", "afluentes", "drena"),
    ORGAO("pratica", "onde", "partes", "funcao", "vasos"),
    ARTICULACAO("pratica", "tipo", "une", "movimentos", "limita"),
    OSSO("pratica", "onde", "articula", "funcao", "observacao"),
    LINFONODO("pratica", "onde", "drena", "manda"),
    GLANDULA("pratica", "onde", "produz", "funcao"),
    ENVOLTORIO("pratica", "onde", "envolve"),
    REGIAO("pratica", "limites", "embaixo"),
    ;

    val fields = fields.toList()

    companion object {
        /** Para a ficha criada na tela: o sistema da peça e o nome em inglês dizem o tipo. */
        fun guess(system: String?, englishName: String): FichaType {
            fun named(pattern: String) = Regex(pattern, RegexOption.IGNORE_CASE).containsMatchIn(englishName)
            return when (system) {
                "esqueletico" -> OSSO

                "articular" -> ARTICULACAO

                "nervoso" -> if (named("nerve|branch|plexus|trunk|ganglion|root")) NERVO else CENTRAL

                "cardiovascular" -> when {
                    named("vein|venous|sinus") -> VEIA
                    named("atrium|ventricle|leaflet|papillary|valve") -> ORGAO
                    else -> ARTERIA
                }

                "respiratorio", "digestorio", "urinario", "genital-masculino", "genital-feminino" -> ORGAO

                "endocrino" -> if (named("node")) LINFONODO else GLANDULA

                "tegumentar" -> REGIAO

                else -> if (named("fascia|bursa|sheath|retinaculum|septum|aponeurosis")) ENVOLTORIO else MUSCULO
            }
        }
    }
}

enum class VersionState { RASCUNHO, EM_REVISAO, APROVADO, PUBLICADO, ARQUIVADO }

enum class VersionOrigin { MANUAL, EXTRACAO }

data class Reference(val field: String, val sourceId: String, val pageStart: Int, val pageEnd: Int)

data class Draft(val fields: Map<String, String>, val references: List<Reference>)

/** O que o arquivo de `content/fichas` diz da ficha, além do texto. [checkedOn]: o dia da conferência feita por IA. */
data class FichaSetup(
    val type: FichaType? = null,
    val group: String? = null,
    val cards: Boolean = true,
    val checkedOn: LocalDate? = null,
)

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
    val aiCheckedOn: String?,
)

data class ItemView(
    val id: String,
    val kind: ContentKind,
    val type: FichaType,
    /** Campos que esta ficha pode ter, na ordem. */
    val fieldKeys: List<String>,
    /** Quando a fonte fala do grupo, e não desta peça. */
    val group: String?,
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
    val type: FichaType,
    val group: String?,
    val number: Int,
    val publishedAt: String,
    /** O dia em que a IA comparou o texto com as fontes, quando foi ela quem conferiu. */
    val aiCheckedOn: String?,
    val fields: Map<String, String>,
    val references: List<Reference>,
)

/** Uma linha da lista de fichas publicadas. O laboratório precisa saber onde o músculo começa e termina; o resto abre depois. */
data class PublishedEntry(val conceptId: String, val fields: Map<String, String>)
