package br.com.fisiovision.content.clinical

import br.com.fisiovision.content.CardSource
import br.com.fisiovision.content.CaseBody
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalLinks
import br.com.fisiovision.content.ProtocolBody
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.ReviewMethod
import br.com.fisiovision.content.questions.QuestionState

/** Gravado em `clinical_version.payload`. O tipo do item decide qual das duas partes existe. */
data class ClinicalBody(
    val case: CaseBody? = null,
    val protocol: ProtocolBody? = null,
    val links: ClinicalLinks = ClinicalLinks(),
)

data class ClinicalDraft(
    val title: String,
    val summary: String?,
    val objective: String?,
    val taxonomyId: String?,
    val body: ClinicalBody,
)

/** O que o dono declara ao registrar a revisão. `checked` são as páginas que ele abriu e conferiu. */
data class ReviewDeclaration(val checked: List<QuestionRef>, val noRealPerson: Boolean, val note: String?)

/** Uma página citada e o que ela sustenta, para conferir afirmação por afirmação. */
data class CitationUse(val ref: QuestionRef, val uses: List<String>)

data class ReviewRecord(
    val number: Int,
    val method: ReviewMethod,
    val reviewer: String,
    val reviewedAt: String,
    val sources: List<CardSource>,
    val noRealPerson: Boolean,
    val note: String?,
)

data class ClinicalVersionView(
    val number: Int,
    val state: QuestionState,
    val title: String,
    val summary: String?,
    val objective: String?,
    val taxonomyId: String?,
    val body: ClinicalBody,
    val updatedAt: String,
    val publishedAt: String?,
    /** O que impede a revisão. Vazio: dá para conferir. */
    val problems: List<String>,
    val citations: List<CitationUse>,
    /** Revisão registrada desta versão. Editar o rascunho a apaga. */
    val review: ReviewRecord?,
)

data class ClinicalAdminView(
    val id: String,
    val kind: ClinicalKind,
    val notice: String,
    val archived: Boolean,
    val open: ClinicalVersionView?,
    val published: ClinicalVersionView?,
    /** Revisões de todas as versões, da mais nova para a mais antiga. */
    val reviews: List<ReviewRecord>,
)

data class ClinicalSummary(
    val id: String,
    val kind: ClinicalKind,
    val title: String,
    val state: QuestionState,
    val number: Int,
    val publishedNumber: Int?,
    val archived: Boolean,
    /** Rascunho completo, à espera da revisão. */
    val ready: Boolean,
    /** Rascunho com a revisão registrada, pronto para publicar. */
    val reviewed: Boolean,
    val updatedAt: String,
)
