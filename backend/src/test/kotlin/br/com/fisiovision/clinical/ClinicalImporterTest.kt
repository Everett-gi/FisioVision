package br.com.fisiovision.clinical

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.clinical.ClinicalDraft
import br.com.fisiovision.content.clinical.ClinicalImporter
import br.com.fisiovision.content.clinical.ClinicalService
import br.com.fisiovision.content.questions.QuestionState
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.platform.FisioVisionProperties
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path

/** Os casos que vêm com o app: completos, citados e nunca no ar sem a conferência do dono. */
class ClinicalImporterTest(
    private val clinical: ClinicalService,
    private val shelf: ClinicalShelf,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
) : IntegrationTest() {
    private fun options() = listOf("ADEQUADA", "INADEQUADA").joinToString {
        """{"text": "opção $it", "rating": "$it", "feedback": "porque sim", "refs": [$REF]}"""
    }

    private fun case(id: String) = """
        {"id": "$id", "title": "DEMO $id", "taxonomyId": "tronco", "case": {"origin": "FICTICIO", "steps": [
          {"stage": "ANAMNESE", "facts": [{"text": "pessoa inventada para teste", "invented": true}],
           "decision": {"question": "e agora?", "multiple": false, "options": [${options()}]}}
        ], "closing": [{"text": "fechamento de teste", "refs": [$REF]}]}}
    """.trimIndent()

    @Test
    fun `todo caso entra uma vez, como rascunho completo, e fica fora do ar`(@TempDir dir: Path) {
        val ids = listOf("caso-demo-um", "caso-demo-dois")
        Files.createDirectories(dir.resolve("casos"))
        ids.forEach { Files.writeString(dir.resolve("casos/$it.json"), case(it)) }
        val shipped = ShippedDrafts(db, properties.copy(contentDir = dir, contentDrafts = true), transactions, clock)
        val importer = ClinicalImporter(clinical, json, shipped)
        importer.run(DefaultApplicationArguments())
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

    private companion object {
        const val REF = """{"sourceId": "demo-superior", "pageStart": 5, "pageEnd": 5}"""
    }
}
