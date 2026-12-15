package br.com.fisiovision.study

import br.com.fisiovision.study.fsrs.Fsrs
import br.com.fisiovision.study.fsrs.FsrsConfig
import br.com.fisiovision.study.fsrs.Memory
import br.com.fisiovision.study.fsrs.Phase
import br.com.fisiovision.study.fsrs.Rating
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.within
import org.assertj.core.api.SoftAssertions.assertSoftly
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.time.Duration
import java.time.Instant

/**
 * O agendador contra a implementação de referência do FSRS. As revisões em `fsrs/vetores.json` foram
 * produzidas pela própria referência (ver tools/fsrs/gerar_vetores.py): datas iguais ao milissegundo,
 * estabilidade e dificuldade iguais até a 9ª casa relativa.
 */
private fun JsonNode.items(): List<JsonNode> = iterator().asSequence().toList()

class FsrsReferenceTest {
    private val battery: JsonNode =
        JsonMapper.builder().build().readTree(javaClass.getResourceAsStream("/fsrs/vetores.json")!!)

    private val schedulers = battery["configs"].properties().associate { (name, c) ->
        name to Fsrs(
            FsrsConfig(
                parameters = c["parameters"].items().map { it.asDouble() },
                desiredRetention = c["desired_retention"].asDouble(),
                learningSteps = c["learning_steps"].items().map { Duration.ofSeconds(it.asLong()) },
                relearningSteps = c["relearning_steps"].items().map { Duration.ofSeconds(it.asLong()) },
                maximumInterval = c["maximum_interval"].asInt(),
                fuzz = false,
            ),
        )
    }

    @Test
    fun `a bateria é grande e passa por todas as fases`() {
        val steps = battery["sequences"].items().flatMap { it["steps"].items() }
        assertThat(battery["reference"].asString()).startsWith("py-fsrs 6.")
        assertThat(steps).hasSizeGreaterThan(3_000)
        assertThat(steps.map { it["state"].asInt() }.toSet()).containsExactlyInAnyOrder(1, 2, 3)
        assertThat(steps.map { it["rating"].asInt() }.toSet()).containsExactlyInAnyOrder(1, 2, 3, 4)
    }

    @Test
    fun `cada revisão sai igual à da referência`() {
        var compared = 0
        assertSoftly { soft ->
            for (sequence in battery["sequences"].items()) {
                val fsrs = schedulers.getValue(sequence["config"].asString())
                var memory = Memory.NEW
                for ((i, step) in sequence["steps"].items().withIndex()) {
                    val where = "${sequence["config"].asString()} começando ${sequence["start"].asString()}, revisão $i"
                    memory =
                        fsrs.review(
                            memory,
                            Rating.entries[step["rating"].asInt() - 1],
                            Instant.parse(step["at"].asString()),
                            0.0,
                        )
                    soft.assertThat(memory.phase.value).`as`(where).isEqualTo(step["state"].asInt())
                    soft.assertThat(memory.step).`as`(where).isEqualTo(step["step"].takeUnless { it.isNull }?.asInt())
                    soft.assertThat(memory.due).`as`(where).isEqualTo(Instant.parse(step["due"].asString()))
                    soft.assertThat(memory.stability!!).`as`(where)
                        .isCloseTo(
                            step["stability"].asDouble(),
                            within(1e-9 * maxOf(1.0, step["stability"].asDouble())),
                        )
                    soft.assertThat(
                        memory.difficulty!!,
                    ).`as`(where).isCloseTo(step["difficulty"].asDouble(), within(1e-9))
                    soft.assertThat(fsrs.retrievability(memory, memory.due!!)).`as`(where)
                        .isCloseTo(step["retrievabilityAtDue"].asDouble(), within(1e-12))
                    compared++
                }
            }
        }
        assertThat(compared).isGreaterThan(3_000)
    }

    @Test
    fun `o espalhamento dos intervalos longos cai no mesmo dia que na referência`() {
        assertSoftly { soft ->
            for (case in battery["fuzz"].items()) {
                val fsrs = Fsrs(FsrsConfig.DEFAULT.copy(maximumInterval = case["maximumInterval"].asInt()))
                val days = case["days"].asLong()
                val draw = case["draw"].asDouble()
                soft.assertThat(fsrs.fuzzed(Duration.ofDays(days), draw).toDays())
                    .`as`("$days dias, sorteio $draw").isEqualTo(case["fuzzed"].asLong())
            }
        }
    }

    @Test
    fun `fuzz só mexe em cartão em revisão`() {
        val fsrs = Fsrs(FsrsConfig.DEFAULT)
        val at = Instant.parse("2026-12-15T10:00:00Z")
        val learning = fsrs.review(Memory.NEW, Rating.ERREI, at, 0.999)
        assertThat(learning.phase).isEqualTo(Phase.APRENDENDO)
        assertThat(learning.due).isEqualTo(at.plusSeconds(60))
    }

    @Test
    fun `parâmetro fora dos limites é recusado`() {
        val bad = FsrsConfig.DEFAULT.parameters.toMutableList().apply { this[20] = 0.0 }
        org.assertj.core.api.Assertions.assertThatThrownBy { FsrsConfig.DEFAULT.copy(parameters = bad) }
            .isInstanceOf(IllegalArgumentException::class.java)
    }
}
