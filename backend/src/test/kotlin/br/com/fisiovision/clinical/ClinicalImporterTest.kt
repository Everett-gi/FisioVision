package br.com.fisiovision.clinical

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.clinical.ClinicalDraft
import br.com.fisiovision.content.clinical.ClinicalImporter
import br.com.fisiovision.content.clinical.ClinicalService
import br.com.fisiovision.content.questions.QuestionState
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.springframework.boot.DefaultApplicationArguments

/** Os casos que vêm com o app: completos, citados e nunca no ar sem a conferência do dono. */
class ClinicalImporterTest(
    private val importer: ClinicalImporter,
    private val clinical: ClinicalService,
    private val shelf: ClinicalShelf,
) : IntegrationTest() {
    private val ids = repoRoot.resolve("content/casos").toFile().listFiles().orEmpty().map { it.nameWithoutExtension }

    @Test
    fun `todo caso entra uma vez, como rascunho completo, e fica fora do ar`() {
        assertThat(ids).isNotEmpty()
        ids.forEach { id ->
            val view = clinical.view(id)!!
            val draft = view.open!!
            assertThat(view.published).`as`(id).isNull()
            assertThat(draft.state).isEqualTo(QuestionState.RASCUNHO)
            assertThat(draft.problems).`as`(id).isEmpty()
            assertThat(draft.review).isNull()
        }
        assertThat(shelf.published(ClinicalKind.CASO).map { it.id }).doesNotContainAnyElementsOf(ids)

        // Reiniciar não desfaz a edição nem traz de volta o que foi jogado fora.
        val (edited, thrown) = ids
        val before = clinical.view(edited)!!.open!!
        clinical.edit(
            edited,
            ClinicalDraft("Título do dono", before.summary, before.objective, before.taxonomyId, before.body),
            "dono",
        )
        clinical.discard(thrown, "dono")
        importer.run(DefaultApplicationArguments())
        assertThat(clinical.view(edited)!!.open!!.title).isEqualTo("Título do dono")
        assertThat(clinical.list(ClinicalKind.CASO).map { it.id }).contains(edited).doesNotContain(thrown)
    }
}
