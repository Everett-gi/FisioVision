package br.com.fisiovision.content

enum class ClinicalKind { CASO, PROTOCOLO }

/** Avisos fixos de todo caso e protocolo. Vêm do servidor para nenhuma tela conseguir ficar sem eles. */
object EducationalNotice {
    private const val CASE =
        "Material de estudo. Este caso é uma simulação para treinar o raciocínio. Não serve para diagnosticar, " +
            "prescrever nem decidir a conduta de uma pessoa real, que precisa de avaliação individual com um " +
            "profissional."
    private const val PROTOCOL =
        "Material de estudo. Este protocolo resume o que a fonte citada descreve. Não é prescrição: exercício " +
            "para uma pessoa real depende de avaliação individual com um profissional."

    fun of(kind: ClinicalKind) = when (kind) {
        ClinicalKind.CASO -> CASE
        ClinicalKind.PROTOCOLO -> PROTOCOL
    }
}

/** Afirmação com a fonte que a sustenta. */
data class CitedText(val text: String, val refs: List<QuestionRef> = emptyList())

/** FICTICIO: história inventada para estudo. RELATO: tirado de relato de caso publicado, citado em `originRefs`. */
enum class CaseOrigin { FICTICIO, RELATO }

enum class CaseStage { APRESENTACAO, ANAMNESE, EXAME, HIPOTESE, OBJETIVOS, CONDUTA, REAVALIACAO }

/**
 * Informação que a etapa revela. `invented` é dado da história (só existe em caso fictício) e aparece
 * marcado assim; qualquer outra é afirmação e precisa de fonte e página.
 */
data class CaseFact(val text: String, val invented: Boolean = false, val refs: List<QuestionRef> = emptyList())

enum class ChoiceRating { ADEQUADA, PARCIAL, INADEQUADA }

/**
 * Opção de uma decisão. `feedback` diz por que é adequada, parcial ou inadequada, sempre com fonte.
 * `consequence` é o que acontece na simulação depois da escolha.
 */
data class CaseOption(
    val key: String = "",
    val text: String,
    val rating: ChoiceRating? = null,
    val feedback: String = "",
    val consequence: String? = null,
    val refs: List<QuestionRef> = emptyList(),
)

data class CaseDecision(
    val question: String,
    val multiple: Boolean = false,
    val options: List<CaseOption> = emptyList(),
)

data class CaseStep(
    val id: String = "",
    val stage: CaseStage,
    val title: String = "",
    val facts: List<CaseFact> = emptyList(),
    val decision: CaseDecision? = null,
    val conceptIds: List<String> = emptyList(),
)

data class CaseBody(
    val origin: CaseOrigin? = null,
    val originRefs: List<QuestionRef> = emptyList(),
    val steps: List<CaseStep> = emptyList(),
    /** O que fica do caso, mostrado só no fim. */
    val closing: List<CitedText> = emptyList(),
)

/**
 * Força da evidência, como a fonte classifica. LACUNA: a fonte diz que falta evidência. NAO_INFORMADA: a fonte
 * não classifica, o que a tela diz com essas palavras; não conta como limitada, porque a fonte não afirmou isso.
 */
enum class EvidenceLevel(val limited: Boolean) {
    ALTA(false),
    MODERADA(false),
    BAIXA(true),
    CONFLITANTE(true),
    OPINIAO(true),
    LACUNA(true),
    NAO_INFORMADA(false),
}

/** `grade` é o grau com as palavras da fonte ("grau B", "certeza muito baixa"). */
data class Evidence(
    val level: EvidenceLevel? = null,
    val grade: String? = null,
    val note: String? = null,
    val refs: List<QuestionRef> = emptyList(),
)

enum class ParameterKind {
    POSICAO,
    EXECUCAO,
    SERIES,
    REPETICOES,
    DURACAO,
    FREQUENCIA,
    DESCANSO,
    CARGA,
    PROGRESSAO,
    REGRESSAO,
    EQUIPAMENTO,
    ERRO_COMUM,
}

data class ExerciseParameter(val kind: ParameterKind, val text: String, val refs: List<QuestionRef> = emptyList())

/** Exercício com só os parâmetros que a fonte traz. O que ela não diz fica de fora, e a tela mostra a falta. */
data class ProtocolExercise(
    val id: String = "",
    val name: String,
    val parameters: List<ExerciseParameter> = emptyList(),
    val evidence: Evidence = Evidence(),
    val conceptIds: List<String> = emptyList(),
    val videoId: String? = null,
)

data class ProtocolPhase(
    val id: String = "",
    val name: String,
    val goals: List<CitedText> = emptyList(),
    val exercises: List<ProtocolExercise> = emptyList(),
    /** Critérios para passar à fase seguinte. */
    val advance: List<CitedText> = emptyList(),
    /** O dono conferiu, e a fonte não define critério para avançar. */
    val advanceMissing: Boolean = false,
)

data class ProtocolBody(
    /** A diretriz ou fonte principal, de onde o protocolo vem. */
    val guidelineId: String? = null,
    /** Condição e contexto para os quais a fonte descreve o protocolo. */
    val condition: CitedText? = null,
    val criteria: List<CitedText> = emptyList(),
    val evidence: Evidence = Evidence(),
    val contraindications: List<CitedText> = emptyList(),
    /** O dono conferiu, e a fonte não traz contraindicação. */
    val contraindicationsMissing: Boolean = false,
    val precautions: List<CitedText> = emptyList(),
    /** Sinais para interromper. */
    val stop: List<CitedText> = emptyList(),
    val phases: List<ProtocolPhase> = emptyList(),
)

/** O que já existe no app e completa o estudo: questões, mapas e outros casos e protocolos. */
data class ClinicalLinks(
    val questionIds: List<String> = emptyList(),
    val diagramIds: List<String> = emptyList(),
    val itemIds: List<String> = emptyList(),
)

data class LinkedStructure(val conceptId: String, val name: StructureName, val ficha: Boolean)

data class LinkedContent(val id: String, val title: String)

/** Os vínculos já resolvidos, só com o que está no ar. */
data class ClinicalExtras(
    val structures: List<LinkedStructure>,
    val videos: List<LinkedContent>,
    val questionIds: List<String>,
    val diagrams: List<LinkedContent>,
    val cases: List<LinkedContent>,
    val protocols: List<LinkedContent>,
)

/** Quem comparou o texto com as fontes. A tela diz qual dos dois foi (ADR-0017). */
enum class ReviewMethod { PESSOA, IA }

/** A revisão registrada, como quem estuda vê: quem fez (pessoa ou IA), quando foi e com quais páginas. */
data class ReviewSeal(val method: ReviewMethod, val reviewedAt: String, val sources: List<CardSource>)

data class PublishedClinical(
    val id: String,
    val kind: ClinicalKind,
    val number: Int,
    val title: String,
    val summary: String?,
    val objective: String?,
    val regionId: String?,
    val case: CaseBody?,
    val protocol: ProtocolBody?,
    val links: ClinicalLinks,
    val publishedAt: String,
    val review: ReviewSeal,
)

/**
 * O que o módulo de prática clínica lê do conteúdo. Só sai versão publicada, e toda versão publicada tem
 * revisão registrada. A versão que um percurso usou continua legível depois de sair do ar.
 */
interface ClinicalShelf {
    fun published(kind: ClinicalKind): List<PublishedClinical>

    fun published(kind: ClinicalKind, id: String): PublishedClinical?

    fun version(id: String, number: Int): PublishedClinical?

    fun extras(item: PublishedClinical): ClinicalExtras
}
