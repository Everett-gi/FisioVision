package br.com.fisiovision.clinical

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalShelf
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.ReviewMethod
import br.com.fisiovision.content.clinical.ClinicalDraft
import br.com.fisiovision.content.clinical.ClinicalImporter
import br.com.fisiovision.content.clinical.ClinicalService
import br.com.fisiovision.content.clinical.ReviewDeclaration
import br.com.fisiovision.content.questions.QuestionState
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.platform.FisioVisionProperties
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.ApplicationRunner
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path
import java.security.MessageDigest
import java.util.HexFormat

/** Os casos que vêm com o app: completos, citados e nunca no ar sem a conferência do dono. */
class ClinicalImporterTest(
    private val clinical: ClinicalService,
    private val shelf: ClinicalShelf,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
    private val runners: List<ApplicationRunner>,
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

    private fun importer(dir: Path): ClinicalImporter {
        val drafts = properties.copy(contentDir = dir, contentDrafts = true)
        return ClinicalImporter(clinical, json, ShippedDrafts(db, drafts, transactions, clock))
    }

    private fun write(dir: Path, folder: String, id: String, text: String) {
        Files.createDirectories(dir.resolve(folder))
        Files.writeString(dir.resolve("$folder/$id.json"), text)
    }

    private fun protocol(id: String, source: String = "demo-superior") = """
        {"id": "$id", "title": "DEMO $id", "summary": "resumo", "taxonomyId": "tronco",
         "protocol": {"guidelineId": "$source", "condition": {"text": "condição de teste", "refs": [$REF]},
          "evidence": {"level": "NAO_INFORMADA"}, "contraindicationsMissing": true,
          "phases": [{"name": "Fase de teste", "exercises": [{"name": "exercício de teste",
            "parameters": [{"kind": "FREQUENCIA", "text": "3 vezes por dia", "refs": [$REF]}],
            "evidence": {"level": "NAO_INFORMADA"}}]}]}}
    """.trimIndent()

    @Test
    fun `protocolo entra uma vez, como rascunho completo, e fica fora do ar`(@TempDir dir: Path) {
        val (edited, thrown) = listOf("protocolo-demo-um", "protocolo-demo-dois")
        listOf(edited, thrown).forEach { write(dir, "protocolos", it, protocol(it)) }
        importer(dir).run(DefaultApplicationArguments())

        val draft = clinical.view(edited)!!.open!!
        assertThat(clinical.view(edited)!!.kind).isEqualTo(ClinicalKind.PROTOCOLO)
        assertThat(clinical.view(edited)!!.published).isNull()
        assertThat(draft.problems).isEmpty()
        assertThat(draft.review).isNull()
        val exercise = draft.body.protocol!!.phases.single().exercises.single()
        assertThat(exercise.parameters.single().text).isEqualTo("3 vezes por dia")
        assertThat(shelf.published(ClinicalKind.PROTOCOLO).map { it.id }).doesNotContain(edited, thrown)

        clinical.edit(edited, ClinicalDraft("Título do dono", null, null, null, draft.body), "dono")
        clinical.discard(thrown, "dono")
        importer(dir).run(DefaultApplicationArguments())
        assertThat(clinical.view(edited)!!.open!!.title).isEqualTo("Título do dono")
        assertThat(clinical.list(ClinicalKind.PROTOCOLO).map { it.id }).contains(edited).doesNotContain(thrown)
    }

    @Test
    fun `o caso já entra ligado ao protocolo que veio junto`(@TempDir dir: Path) {
        write(dir, "protocolos", "protocolo-demo-ligado", protocol("protocolo-demo-ligado"))
        val links = """"links": {"itemIds": ["protocolo-demo-ligado"]}, "case":"""
        write(dir, "casos", "caso-demo-ligado", case("caso-demo-ligado").replace(""""case":""", links))
        importer(dir).run(DefaultApplicationArguments())
        assertThat(clinical.view("caso-demo-ligado")!!.open!!.body.links.itemIds)
            .containsExactly("protocolo-demo-ligado")
    }

    /** O que a IA leu, assinado com o SHA-256 do arquivo, como `tools/conferencia/assinar.mjs` faz. */
    private fun sign(dir: Path, vararg texts: Pair<String, String>) {
        val entries = texts.joinToString { (id, text) ->
            val sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))
            """"$id": {"date": "2026-12-25", "sha256": "$sha"}"""
        }
        Files.writeString(dir.resolve("conferencia-clinica.json"), "{$entries}")
    }

    @Test
    fun `a conferência da IA entra junto, só para o texto que ela leu, e o selo diz que foi ela`(@TempDir dir: Path) {
        val (read, changed) = listOf("caso-demo-lido", "caso-demo-mudado")
        write(dir, "casos", read, case(read))
        write(dir, "casos", changed, case(changed).replace("pessoa inventada", "outra pessoa inventada"))
        sign(dir, read to case(read), changed to case(changed))
        importer(dir).run(DefaultApplicationArguments())

        assertThat(clinical.view(changed)!!.open!!.review).`as`("mudou depois da conferência").isNull()
        val review = clinical.view(read)!!.open!!.review!!
        assertThat(review.method).isEqualTo(ReviewMethod.IA)
        assertThat(review.reviewer).isEqualTo("Inteligência artificial")
        assertThat(review.reviewedAt).startsWith("2026-12-25")
        assertThat(review.sources.map { it.pageStart }).containsExactly(5)
        assertThat(clinical.view(read)!!.published).`as`("publicar é do dono").isNull()

        clinical.publish(read, "dono")
        val seal = shelf.published(ClinicalKind.CASO, read)!!.review
        assertThat(seal.method).isEqualTo(ReviewMethod.IA)
        clinical.archive(read, "dono")
    }

    @Test
    fun `arquivo corrigido troca só o rascunho em que ninguém mexeu`(@TempDir dir: Path) {
        val ids = listOf("caso-demo-intocado", "caso-demo-editado", "caso-demo-conferido", "caso-demo-no-ar")
        val (untouched, edited, checked, onAir) = ids
        ids.forEach { write(dir, "casos", it, case(it)) }
        importer(dir).run(DefaultApplicationArguments())

        val pages = listOf(QuestionRef("demo-superior", 5, 5))
        val before = clinical.view(edited)!!.open!!
        clinical.edit(edited, ClinicalDraft("Título do dono", null, null, before.taxonomyId, before.body), "dono")
        clinical.review(checked, ReviewDeclaration(pages, noRealPerson = true, note = null), "dono")
        clinical.review(onAir, ReviewDeclaration(pages, noRealPerson = true, note = null), "dono")
        clinical.publish(onAir, "dono")

        val fixed = ids.associateWith { case(it).replace("fechamento de teste", "fechamento corrigido") }
        fixed.forEach { (id, text) -> write(dir, "casos", id, text) }
        sign(dir, *fixed.toList().toTypedArray())
        repeat(2) { importer(dir).run(DefaultApplicationArguments()) }

        fun closing(id: String): String {
            val view = clinical.view(id)!!
            return (view.open ?: view.published!!).body.case!!.closing.single().text
        }
        assertThat(closing(untouched)).isEqualTo("fechamento corrigido")
        assertThat(clinical.view(untouched)!!.open!!.review!!.method).isEqualTo(ReviewMethod.IA)
        assertThat(clinical.view(untouched)!!.open!!.number).isEqualTo(1)
        listOf(edited, checked, onAir).forEach { assertThat(closing(it)).`as`(it).isEqualTo("fechamento de teste") }
        assertThat(clinical.view(edited)!!.open!!.title).isEqualTo("Título do dono")
        assertThat(clinical.view(edited)!!.open!!.review).isNull()
        assertThat(clinical.view(checked)!!.open!!.review!!.method).isEqualTo(ReviewMethod.PESSOA)
        clinical.archive(onAir, "dono")
    }

    @Test
    fun `a revisão do dono toma o lugar da revisão da IA`(@TempDir dir: Path) {
        val id = "caso-demo-duas-revisoes"
        write(dir, "casos", id, case(id))
        sign(dir, id to case(id))
        importer(dir).run(DefaultApplicationArguments())
        val pages = clinical.view(id)!!.open!!.citations.map { it.ref }
        val view = clinical.review(id, ReviewDeclaration(pages, noRealPerson = true, note = null), "dono")
        assertThat(view.reviews.single().method).isEqualTo(ReviewMethod.PESSOA)
    }

    /** Caso e protocolo apontam para questões e mapas: se subirem antes, o vínculo não existe e eles ficam de fora. */
    @Test
    fun `na subida, casos e protocolos vêm depois das questões e dos mapas`() {
        val order = runners.map { it.javaClass.simpleName }
        assertThat(order).containsSubsequence("QuestionImporter", "DiagramImporter", "ClinicalImporter")
    }

    @Test
    fun `caso ou protocolo com defeito não derruba a subida e não impede os outros`(@TempDir dir: Path) {
        write(dir, "protocolos", "a-defeito", protocol("protocolo-demo-defeito", source = "fonte-que-nao-existe"))
        write(dir, "protocolos", "b-bom", protocol("protocolo-demo-bom"))
        write(dir, "casos", "a-defeito", case("caso-demo-defeito").replace("demo-superior", "fonte-que-nao-existe"))
        write(dir, "casos", "b-bom", case("caso-demo-bom"))
        importer(dir).run(DefaultApplicationArguments())
        assertThat(clinical.view("protocolo-demo-defeito")).isNull()
        assertThat(clinical.view("caso-demo-defeito")).isNull()
        assertThat(clinical.view("protocolo-demo-bom")).isNotNull()
        assertThat(clinical.view("caso-demo-bom")).isNotNull()
    }

    private companion object {
        const val REF = """{"sourceId": "demo-superior", "pageStart": 5, "pageEnd": 5}"""
    }
}
