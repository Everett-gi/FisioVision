package br.com.fisiovision.content

import br.com.fisiovision.IntegrationTest
import br.com.fisiovision.content.clinical.ClinicalImporter
import br.com.fisiovision.content.clinical.ClinicalService
import br.com.fisiovision.content.diagrams.DiagramDraft
import br.com.fisiovision.content.diagrams.DiagramImporter
import br.com.fisiovision.content.diagrams.DiagramKind
import br.com.fisiovision.content.diagrams.DiagramService
import br.com.fisiovision.content.diagrams.TimelineUnit
import br.com.fisiovision.content.editorial.ContentKind
import br.com.fisiovision.content.editorial.Draft
import br.com.fisiovision.content.editorial.EditorialService
import br.com.fisiovision.content.editorial.EditorialStore
import br.com.fisiovision.content.editorial.FichaImporter
import br.com.fisiovision.content.editorial.FichaType
import br.com.fisiovision.content.questions.QuestionImporter
import br.com.fisiovision.content.questions.QuestionService
import br.com.fisiovision.content.questions.QuestionState
import br.com.fisiovision.content.questions.QuizDraft
import br.com.fisiovision.content.questions.QuizImporter
import br.com.fisiovision.content.questions.QuizService
import br.com.fisiovision.content.shipped.ShippedDrafts
import br.com.fisiovision.platform.FisioVisionProperties
import br.com.fisiovision.platform.persistence.schema.tables.references.ANATOMY_CONCEPT
import br.com.fisiovision.platform.persistence.schema.tables.references.FLASHCARD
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
import java.security.MessageDigest
import java.util.HexFormat

/** O que vem com o app em `content/`: entra uma vez, como rascunho, e o que o dono faz prevalece. */
class ShippedDraftsTest(
    private val editorial: EditorialService,
    private val fichas: EditorialStore,
    private val questions: QuestionService,
    private val diagrams: DiagramService,
    private val quizzes: QuizService,
    private val clinical: ClinicalService,
    private val json: JsonMapper,
    private val properties: FisioVisionProperties,
    private val db: DSLContext,
    private val transactions: TransactionTemplate,
) : IntegrationTest() {
    private fun import(dir: Path) {
        val shipped = ShippedDrafts(db, properties.copy(contentDir = dir, contentDrafts = true), transactions, clock)
        FichaImporter(editorial, shipped, json).run(DefaultApplicationArguments())
        QuestionImporter(questions, shipped, json).run(DefaultApplicationArguments())
        DiagramImporter(diagrams, shipped, json).run(DefaultApplicationArguments())
        QuizImporter(quizzes, shipped, json).run(DefaultApplicationArguments())
        ClinicalImporter(clinical, json, shipped).run(DefaultApplicationArguments())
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

    private fun map(id: String, page: Int = 5) = """
        {"id": "$id", "title": "DEMO $id",
         "nodes": [{"id": "a", "label": "conceito A", "group": "CONCEITO"},
                   {"id": "b", "label": "conceito B", "group": "NERVO", "note": "nota", "refs": [${ref(page)}]}],
         "edges": [{"from": "a", "to": "b", "label": "inclui", "refs": [${ref(page)}]}]}
    """.trimIndent()

    private fun timeline(id: String, page: Int = 5) = """
        {"id": "$id", "title": "DEMO $id", "unit": "SEMANA", "since": "dia da cirurgia",
         "events": [{"start": 2, "end": 6, "title": "fase dois", "refs": [${ref(page)}]},
                    {"start": 0, "end": 2, "title": "fase um", "label": "primeiras duas semanas", "group": "proteção",
                     "description": "o que acontece", "milestone": true, "refs": [${ref(5)}]}]}
    """.trimIndent()

    private fun quiz(id: String, vararg questionIds: String) = """
        {"id": "$id", "title": "DEMO $id", "timeLimitMin": 20,
         "questionIds": [${questionIds.joinToString { "\"$it\"" }}]}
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
    fun `ficha traz tipo, grupo e a conferência da IA, e acompanha o arquivo até alguém mexer`(@TempDir dir: Path) {
        val (nerve, edited) = listOf("nerves--sural-nerve", "nerves--saphenous-nerve")
        fun typed(concept: String, text: String) =
            """{"conceptId": "$concept", "type": "NERVO", "group": "nervos da perna",
            "cards": false, "fields": {"sente": {"text": "$text", "refs": [${ref(5)}]}}}"""
        fun sign() {
            val text = Files.readString(dir.resolve("fichas/lote.json"))
            val sha = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.toByteArray()))
            Files.writeString(
                dir.resolve("conferencia-fichas.json"),
                """{"lote.json": {"date": "2026-12-26", "sha256": "$sha"}}""",
            )
        }
        write(dir, "fichas", listOf(typed(nerve, "texto um"), typed(edited, "texto um")))
        sign()
        import(dir)
        val item = fichas.item(fichas.itemForConcept(ContentKind.FICHA_ANATOMICA, nerve)!!)!!
        assertThat(item.type).isEqualTo(FichaType.NERVO)
        assertThat(item.group).isEqualTo("nervos da perna")
        assertThat(item.open!!.aiCheckedOn).isEqualTo("2026-12-26")
        val mine = fichas.itemForConcept(ContentKind.FICHA_ANATOMICA, edited)!!
        editorial.edit(mine, Draft(mapOf("sente" to "texto do dono"), draft(edited)!!.references), "dono")
        assertThat(draft(edited)!!.aiCheckedOn).`as`("a IA não leu o texto do dono").isNull()

        write(dir, "fichas", listOf(typed(nerve, "texto dois"), typed(edited, "texto dois")))
        import(dir)
        assertThat(draft(nerve)!!.fields).containsEntry("sente", "texto dois")
        assertThat(draft(nerve)!!.aiCheckedOn).`as`("arquivo mudado perde a conferência").isNull()
        assertThat(draft(edited)!!.fields).containsEntry("sente", "texto do dono")
        sign()
        import(dir)
        assertThat(draft(nerve)!!.aiCheckedOn).isEqualTo("2026-12-26")

        editorial.publish(item.id, "dono")
        val published = fichas.published(ContentKind.FICHA_ANATOMICA, nerve)!!
        assertThat(published.aiCheckedOn).isEqualTo("2026-12-26")
        assertThat(published.group).isEqualTo("nervos da perna")
        assertThat(db.fetchCount(FLASHCARD, FLASHCARD.ITEM_ID.eq(item.id))).`as`("esta só se lê").isZero()
        write(dir, "fichas", listOf(typed(nerve, "texto três"), typed(edited, "texto três")))
        import(dir)
        assertThat(fichas.published(ContentKind.FICHA_ANATOMICA, nerve)!!.fields).containsEntry("sente", "texto dois")
        editorial.archive(item.id, "dono")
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
    fun `mapa entra uma vez, pronto para conferir, e o que o dono fez fica`(@TempDir dir: Path) {
        val (edited, thrown, broken) = listOf("demo-mapa-um", "demo-mapa-dois", "demo-mapa-tres")
        write(dir, "mapas", listOf(map(edited), map(thrown), map(broken, page = 9_999)))
        import(dir)

        val shipped = diagrams.view(edited)!!
        assertThat(shipped.published).isNull()
        assertThat(shipped.open!!.problems).isEmpty()
        assertThat(shipped.open.body.root).isEqualTo("a")
        assertThat(shipped.open.body.edges.single().refs.single().pageEnd).isEqualTo(5)
        assertThat(diagrams.view(broken)).`as`("página que não existe").isNull()

        diagrams.edit(edited, DiagramDraft("título do dono", null, null, shipped.open.body), "dono")
        diagrams.discard(thrown, "dono")
        import(dir)
        assertThat(diagrams.view(edited)!!.open!!.title).isEqualTo("título do dono")
        assertThat(diagrams.view(thrown)).isNull()
    }

    @Test
    fun `linha do tempo entra uma vez, pronta para conferir, e o que o dono fez fica`(@TempDir dir: Path) {
        val (edited, thrown, broken) = listOf("demo-linha-um", "demo-linha-dois", "demo-linha-tres")
        write(dir, "linhas-do-tempo", listOf(timeline(edited), timeline(thrown), timeline(broken, page = 9_999)))
        import(dir)

        val shipped = diagrams.view(edited)!!
        assertThat(shipped.kind).isEqualTo(DiagramKind.LINHA_DO_TEMPO)
        assertThat(shipped.published).isNull()
        assertThat(shipped.open!!.problems).isEmpty()
        val body = shipped.open.body
        assertThat(body.unit).isEqualTo(TimelineUnit.SEMANA)
        assertThat(body.since).isEqualTo("dia da cirurgia")
        assertThat(body.events.map { it.title }).`as`("em ordem de tempo").containsExactly("fase um", "fase dois")
        val first = body.events.first()
        assertThat(first.label).isEqualTo("primeiras duas semanas")
        assertThat(first.group).isEqualTo("proteção")
        assertThat(first.description).isEqualTo("o que acontece")
        assertThat(first.milestone).isTrue()
        assertThat(first.refs.single().pageEnd).isEqualTo(5)
        assertThat(diagrams.view(broken)).`as`("página que não existe").isNull()

        diagrams.edit(edited, DiagramDraft("título do dono", null, null, body), "dono")
        diagrams.discard(thrown, "dono")
        import(dir)
        assertThat(diagrams.view(edited)!!.open!!.title).isEqualTo("título do dono")
        assertThat(diagrams.view(thrown)).isNull()
    }

    @Test
    fun `simulado entra uma vez, na ordem do arquivo, e o que o dono fez fica`(@TempDir dir: Path) {
        val (one, two) = listOf("demo-simulado-q1", "demo-simulado-q2")
        val (edited, archived) = listOf("demo-simulado-um", "demo-simulado-dois")
        write(dir, "questoes", listOf(one, two).map(::question))
        write(dir, "simulados", listOf(quiz(edited, two, one), quiz(archived, one)))
        import(dir)

        val shipped = quizzes.view(edited)!!
        assertThat(shipped.state).isEqualTo(QuestionState.RASCUNHO)
        assertThat(shipped.timeLimitMin).isEqualTo(20)
        assertThat(shipped.questions.map { it.id }).containsExactly(two, one)

        quizzes.edit(edited, QuizDraft("título do dono", null, null, listOf(one)), "dono")
        quizzes.archive(archived, "dono")
        import(dir)
        assertThat(quizzes.view(edited)!!.title).isEqualTo("título do dono")
        assertThat(quizzes.view(edited)!!.questions.map { it.id }).containsExactly(one)
        assertThat(quizzes.view(archived)!!.state).isEqualTo(QuestionState.ARQUIVADO)
    }

    @Test
    fun `questão descartada sai do simulado, antes ou depois de ele entrar`(@TempDir dir: Path) {
        val (kept, before, after) = listOf("demo-fica", "demo-sai-antes", "demo-sai-depois")
        val (partial, empty) = listOf("demo-simulado-parcial", "demo-simulado-vazio")
        write(dir, "questoes", listOf(kept, before, after).map(::question))
        import(dir)
        questions.discard(before, "dono")
        write(dir, "simulados", listOf(quiz(partial, before, kept, after), quiz(empty, before)))
        import(dir)
        assertThat(quizzes.view(partial)!!.questions.map { it.id }).containsExactly(kept, after)
        assertThat(quizzes.view(empty)).`as`("sem nenhuma questão, espera").isNull()

        questions.discard(after, "dono")
        assertThat(quizzes.view(partial)!!.questions.map { it.id }).containsExactly(kept)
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
        fun items(folder: String): List<JsonNode> = content.resolve(folder).toFile().listFiles().orEmpty().sorted()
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
            assertThat(items("fichas").filter { it["type"] != null }).allSatisfy { file ->
                val concept = file["conceptId"].asString()
                assertThat(draft(concept)!!.aiCheckedOn)
                    .`as`("$concept mudou depois da conferência: compare com as fontes e rode assinar.mjs")
                    .isNotNull()
                assertThat(draft(concept)!!.fields).`as`("$concept: nada foi cortado ao salvar")
                    .isEqualTo(file["fields"].properties().associate { it.key to it.value["text"].asString() })
            }
            val ids = items("questoes").map { it["id"].asString() }
            assertThat(ids).isNotEmpty().doesNotHaveDuplicates().allSatisfy { id ->
                val view = questions.view(id)?.open
                assertThat(view).`as`("$id não entrou").isNotNull()
                assertThat(view!!.problems).`as`(id).isEmpty()
                assertThat(view.body.explanation).`as`(id).isNotBlank()
                assertThat(view.references).`as`(id).allSatisfy { assertThat(it.sourceId).isIn(sources) }
            }
            val known = db.select(ANATOMY_CONCEPT.ID).from(ANATOMY_CONCEPT).fetchSet(ANATOMY_CONCEPT.ID)
            val maps = items("mapas").map { it["id"].asString() }
            assertThat(maps).isNotEmpty().doesNotHaveDuplicates().allSatisfy { id ->
                val view = diagrams.view(id)?.open
                assertThat(view).`as`("$id não entrou").isNotNull()
                assertThat(view!!.problems).`as`(id).isEmpty()
                assertThat(view.body.edges).`as`("$id: toda ligação tem página").allSatisfy {
                    assertThat(it.refs).`as`("${it.from} → ${it.to}").isNotEmpty()
                }
                assertThat(view.body.nodes.mapNotNull { it.conceptId }).`as`(id).isSubsetOf(known)
                val refs = view.body.nodes.flatMap { it.refs } + view.body.edges.flatMap { it.refs }
                assertThat(refs.map { it.sourceId }).`as`(id).isSubsetOf(sources)
            }
            val timelines = items("linhas-do-tempo").map { it["id"].asString() }
            assertThat(maps + timelines).`as`("mapa e linha do tempo dividem a mesma tabela").doesNotHaveDuplicates()
            assertThat(timelines).allSatisfy { id ->
                val view = diagrams.view(id)
                assertThat(view).`as`("$id não entrou").isNotNull()
                assertThat(view!!.kind).`as`(id).isEqualTo(DiagramKind.LINHA_DO_TEMPO)
                assertThat(view.open!!.problems).`as`(id).isEmpty()
                assertThat(view.open.body.events.flatMap { it.refs }.map { it.sourceId }).`as`(id).isSubsetOf(sources)
            }
            val quizFiles = items("simulados")
            assertThat(quizFiles.map { it["id"].asString() }).isNotEmpty().doesNotHaveDuplicates()
            assertThat(quizFiles).allSatisfy { file ->
                val id = file["id"].asString()
                val listed = file["questionIds"].toList().map { it.asString() }
                assertThat(listed).`as`(id).doesNotHaveDuplicates().isSubsetOf(ids)
                assertThat(quizzes.view(id)!!.questions.map { it.id }).`as`(id).isEqualTo(listed)
            }
            val clinicalFiles = listOf(ClinicalKind.PROTOCOLO to "protocolos", ClinicalKind.CASO to "casos")
                .flatMap { (kind, folder) -> files(content, folder).map { kind to it } }
            assertThat(clinicalFiles.map { (_, file) -> file["id"].asString() }).doesNotHaveDuplicates()
            assertThat(clinicalFiles).allSatisfy { (kind, file) ->
                val id = file["id"].asString()
                val view = clinical.view(id)
                assertThat(view).`as`("$id não entrou").isNotNull()
                assertThat(view!!.kind).`as`(id).isEqualTo(kind)
                assertThat(view.open!!.problems).`as`(id).isEmpty()
                assertThat(view.open.citations.map { it.ref.sourceId }).`as`(id).isNotEmpty().isSubsetOf(sources)
                assertThat(view.open.review?.method)
                    .`as`("$id mudou depois da conferência: compare com as fontes e rode tools/conferencia/assinar.mjs")
                    .isEqualTo(ReviewMethod.IA)
                val written = texts(if (kind == ClinicalKind.CASO) file["case"] else file["protocol"])
                val saved = texts(json.readTree(json.writeValueAsString(view.open.body)))
                assertThat(saved).`as`("$id: nada foi cortado ao salvar").containsAll(written)
            }
            // Texto acima do limite seria cortado em silêncio.
            val texts = items("questoes").flatMap { q -> q["choices"].orEmpty().toList() + q }
                .mapNotNull { it["explanation"]?.asString() }
            assertThat(texts).allSatisfy { assertThat(it.length).isLessThanOrEqualTo(MAX_EXPLANATION) }
        }
    }

    /** Livro de mais de cem anos ajuda no detalhe, mas a anatomia dele mudou de nome e às vezes de fato (ADR-0019). */
    @Test
    fun `o livro antigo nunca é a única fonte de um campo`() {
        val alone = repoRoot.resolve("content/fichas").toFile().listFiles().orEmpty().flatMap { file ->
            json.readTree(file).toList().flatMap { ficha ->
                ficha["fields"].properties().filter { (_, field) ->
                    field["refs"].toList().all { it["source"].asString() == "gray-1910" }
                }.map { (name, _) -> "${ficha["conceptId"].asString()}: $name" }
            }
        }
        assertThat(alone).isEmpty()
    }

    /** O rodapé do Lab 6 diz CC BY-NC-SA, e o resto do livro é CC BY. Laboratório novo só entra com o rodapé conferido. */
    @Test
    fun `do manual de Iowa só entram os laboratórios com licença conferida`() {
        val labs = listOf("fichas", "questoes", "mapas", "linhas-do-tempo")
            .flatMap { repoRoot.resolve("content/$it").toFile().listFiles().orEmpty().toList() }
            .flatMap { json.readTree(it).findParents("source") }
            .filter { it["source"].asString() == "iowa-lab-manual" }
            .flatMap { it["page"].asInt()..(it["to"] ?: it["page"]).asInt() }
        assertThat(labs.toSet()).isNotEmpty().isSubsetOf(1, 4, 5, 7)
    }

    private fun files(content: Path, folder: String) =
        content.resolve(folder).toFile().listFiles().orEmpty().sorted().map { json.readTree(it) }

    private fun texts(node: JsonNode): List<String> =
        listOf("text", "name", "question", "feedback", "consequence", "title", "note", "grade")
            .flatMap { node.findValues(it) }.filter { it.isString }.map { it.asString() }

    private fun JsonNode?.orEmpty(): Iterable<JsonNode> = this ?: emptyList()

    private companion object {
        const val MAX_EXPLANATION = 1_000
    }
}
