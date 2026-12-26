package br.com.fisiovision.study

import br.com.fisiovision.content.QuestionText
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import tools.jackson.databind.JsonNode
import tools.jackson.databind.json.JsonMapper
import java.nio.ByteBuffer
import java.nio.file.Path
import java.security.MessageDigest
import java.time.Instant
import java.time.ZoneId
import kotlin.random.Random

/**
 * Contas que o aparelho sem internet refaz do lado dele (`frontend/src/offline`). O arquivo é o mesmo que o teste de lá
 * confere: mudar uma conta aqui sem mudar a outra derruba os dois.
 */
class OfflineContractTest {
    private val contract = JsonMapper.builder().build().readTree(
        Path.of(System.getProperty("fisiovision.repo-root"), "frontend/src/offline/contrato.json").toFile(),
    )

    private fun items(name: String): List<JsonNode> =
        contract[name].iterator().asSequence().toList().also { assertThat(it).isNotEmpty() }

    @Test
    fun `o sorteio e a ordem dos cartões`() = items("sorteios").forEach {
        val person = it["pessoa"].asString()
        val card = it["cartao"].asString()
        assertThat(draw(person, card, it["revisao"].asInt(), it["posicao"].asInt())).isEqualTo(it["sorteio"].asDouble())
        val hash = MessageDigest.getInstance("SHA-256").digest("$person|$card".toByteArray())
        assertThat(ByteBuffer.wrap(hash).long.toString()).isEqualTo(it["ordem"].asString())
    }

    @Test
    fun `a ordem das opções de um caso`() = items("opcoes").forEach { case ->
        fun list(name: String) = case[name].iterator().asSequence().map { it.asString() }.toList()
        val shown = list("opcoes").shuffled(Random(case["semente"].asString().hashCode()))
        assertThat(shown).isEqualTo(list("mostradas"))
    }

    @Test
    fun `o dia de estudo`() = items("dias").forEach {
        val zone = ZoneId.of(it["fuso"].asString())
        val day = StudyDays.of(Instant.parse(it["em"].asString()), zone)
        assertThat(day.toString()).isEqualTo(it["dia"].asString())
        assertThat(StudyDays.start(day, zone)).isEqualTo(Instant.parse(it["comeco"].asString()))
    }

    @Test
    fun `a comparação da resposta curta`() = items("textos").forEach {
        assertThat(QuestionText.normalize(it["texto"].asString())).isEqualTo(it["comparado"].asString())
    }
}
