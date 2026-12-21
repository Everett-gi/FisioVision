package br.com.fisiovision.content

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.content.editorial.ContentKind
import br.com.fisiovision.content.editorial.Draft
import br.com.fisiovision.content.editorial.EditorialService
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.content.editorial.FichaImporter
import br.com.fisiovision.content.questions.QuestionImporter
import br.com.fisiovision.content.questions.QuestionService
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.platform.FisioVisionProperties
import org.assertj.core.api.Assertions.assertThat
import org.jooq.DSLContext
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.io.TempDir
import org.springframework.boot.DefaultApplicationArguments
import org.springframework.transaction.support.TransactionTemplate
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.nio.file.Files
import java.nio.file.Path

/** Fichas e questões que vêm com o app: entram uma vez, como rascunho, e o que o dono faz prevalece. */
class ShippedDraftsTest(
    private val editorial: EditorialService,
    private val fichas: EditorialStore,
    private val questions: QuestionService,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
) : IntegrationTest() {
    private fun import(dir: Path) {
        val shipped = ShippedDrafts(db, properties.copy(contentDir = dir, contentDrafts = true), transactions, clock)
        FichaImporter(editorial, shipped, json).run(DefaultApplicationArguments())
        QuestionImporter(questions, shipped, json).run(DefaultApplicationArguments())
    }

    private fun write(dir: Path, folder: String, items: List<String>) {
        Files.createDirectories(dir.resolve(folder))
        Files.writeString(dir.resolve("$folder/lote.json"), items.joinToString(",", "[", "]"))
    }

    private fun ficha(concept: String, page: Int = 5) =
        """{"conceptId": "$concept", "fields": {"acao": {"text": "ação de teste", "refs": [${ref(page)}]}}}"""

    private fun question(id: String) = """
        {"id": "$id", "type": "VERDADEIRO_FALSO", "stem": "DEMO $id", "statementTrue": true, "difficulty": "FACIL",
         "explanation": "porque sim", "refs": [${ref(5)}]}
    """.trimIndent()

    private fun ref(page: Int) = """{"source": "demo-superior", "page": $page}"""

    private fun draft(concept: String) =
        fichas.itemForConcept(ContentKind.FICHA_ANATOMICA, concept)?.let(fichas::item)?.open

    @Test
    fun `entra uma vez, sem autor, e não volta depois de editado ou descartado`(@TempDir dir: Path) {
        val (edited, thrown, taken) = listOf("muscles--sartorio", "muscles--popliteo", "muscles--plantar")
        val mine = editorial.createFicha(taken, "dono").id
        write(dir, "fichas", listOf(edited, thrown, taken).map(::ficha))
        write(dir, "questoes", listOf("demo-questao-um", "demo-questao-dois").map(::question))
        import(dir)

        val shipped = draft(edited)!!
        assertThat(shipped.fields).containsEntry("acao", "ação de teste")
        assertThat(shipped.references.single().pageEnd).isEqualTo(5)
        assertThat(shipped.authorName).isNull()
        assertThat(fichas.published(ContentKind.FICHA_ANATOMICA, edited)).isNull()
        assertThat(fichas.item(mine)!!.open!!.fields).`as`("a ficha do dono fica").isEmpty()
        val question = questions.view("demo-questao-um")!!
        assertThat(question.published).isNull()
        assertThat(question.open!!.problems).isEmpty()

        val itemId = fichas.itemForConcept(ContentKind.FICHA_ANATOMICA, edited)!!
        editorial.edit(itemId, Draft(mapOf("acao" to "texto do dono"), shipped.references), "dono")
        editorial.discard(fichas.itemForConcept(ContentKind.FICHA_ANATOMICA, thrown)!!, "dono")
        questions.discard("demo-questao-dois", "dono")
        import(dir)
        assertThat(draft(edited)!!.fields).containsEntry("acao", "texto do dono")
        assertThat(draft(thrown)).isNull()
        assertThat(questions.view("demo-questao-dois")).isNull()
        // Descartar a que veio com o app deixa o lugar livre para a do dono.
        assertThat(editorial.createFicha(thrown, "dono").open).isNotNull()
    }

    @Test
    fun `item com defeito fica de fora e não derruba os outros nem a subida`(@TempDir dir: Path) {
        val (broken, good) = listOf("muscles--soleo", "muscles--gluteo-medio")
        write(dir, "fichas", listOf(ficha("muscles--nao-existe"), ficha(broken, page = 9_999), ficha(good)))
        import(dir)
        assertThat(draft(broken)).isNull()
        assertThat(draft(good)).isNotNull()

        // Corrigido o arquivo, entra na subida seguinte.
        write(dir, "fichas", listOf(ficha(broken)))
        import(dir)
        assertThat(draft(broken)).isNotNull()
    }

    @Test
    fun `questão sem região aparece no filtro do corpo todo, e só nele`(@TempDir dir: Path) {
        val id = "demo-corpo-todo"
        write(dir, "questoes", listOf(question(id)))
        import(dir)
        questions.publish(listOf(id), "dono")

        fun ids(region: String?) = questions.published(QuestionFilter(regionId = region)).map { it.id }
        assertThat(ids(QuestionFilter.NO_REGION)).contains(id)
        assertThat(ids(null)).contains(id)
        assertThat(ids("membros-superiores")).doesNotContain(id)
        questions.archive(id, "dono")
    }

    /** O conteúdo de verdade, num banco sem fichas. Nada fica: a transação é desfeita no fim. */
    @Test
    fun `tudo que vem em content entra completo, com página em cada campo`() {
        val content = repoRoot.resolve("content")
        fun items(folder: String): List<JsonNode> = content.resolve(folder).toFile().listFiles()!!.sorted()
            .flatMap { json.readTree(it).toList() }

        val sources = json.readTree(content.resolve("fontes.json").toFile()).toList().map { it["id"].asString() }
        transactions.executeWithoutResult { status ->
            status.setRollbackOnly()
            db.execute("update content_item set concept_id = null")
            db.execute("delete from shipped_draft")
            import(content)

            val concepts = items("fichas").map { it["conceptId"].asString() }
            assertThat(concepts).isNotEmpty().doesNotHaveDuplicates().allSatisfy { concept ->
                val view = draft(concept)
                assertThat(view).`as`("$concept não entrou").isNotNull()
                assertThat(view!!.references.map { it.field }.toSet()).`as`(concept).isEqualTo(view.fields.keys)
                assertThat(view.references).`as`(concept).allSatisfy { assertThat(it.sourceId).isIn(sources) }
            }
            val ids = items("questoes").map { it["id"].asString() }
            assertThat(ids).isNotEmpty().doesNotHaveDuplicates().allSatisfy { id ->
                val view = questions.view(id)?.open
                assertThat(view).`as`("$id não entrou").isNotNull()
                assertThat(view!!.problems).`as`(id).isEmpty()
                assertThat(view.body.explanation).`as`(id).isNotBlank()
                assertThat(view.references).`as`(id).allSatisfy { assertThat(it.sourceId).isIn(sources) }
            }
            // Texto acima do limite seria cortado em silêncio.
            val texts = items("questoes").flatMap { q -> q["choices"].orEmpty().toList() + q }
                .mapNotNull { it["explanation"]?.asString() }
            assertThat(texts).allSatisfy { assertThat(it.length).isLessThanOrEqualTo(MAX_EXPLANATION) }
        }
    }

    private fun JsonNode?.orEmpty(): Iterable<JsonNode> = this ?: emptyList()

    private companion object {
        const val MAX_EXPLANATION = 1_000
    }
}
