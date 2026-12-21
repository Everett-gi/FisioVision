package br.com.fisiovision.content

import br.com.fisiovision.content.clinical.ClinicalBody
import br.com.fisiovision.content.clinical.ClinicalRules
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

/** Regras de caso e protocolo, sem banco. Todo texto é de teste. */
class ClinicalRulesTest {
    private val ref = QuestionRef("fonte-a", 3, 3)
    private val other = QuestionRef("fonte-b", 7, 8)

    private val option =
        CaseOption(text = "opção A", rating = ChoiceRating.ADEQUADA, feedback = "porque sim", refs = listOf(ref))
    private val case = CaseBody(
        origin = CaseOrigin.FICTICIO,
        steps = listOf(
            CaseStep(
                stage = CaseStage.ANAMNESE,
                facts = listOf(CaseFact("dado inventado", invented = true), CaseFact("afirmação", refs = listOf(ref))),
                decision = CaseDecision(
                    "o que fazer?",
                    options = listOf(option, option.copy(text = "opção B", rating = ChoiceRating.INADEQUADA)),
                ),
            ),
        ),
    )

    private val protocol = ProtocolBody(
        guidelineId = "fonte-a",
        condition = CitedText("condição de teste", listOf(ref)),
        evidence = Evidence(EvidenceLevel.LACUNA, note = "a fonte diz que falta estudo", refs = listOf(ref)),
        contraindicationsMissing = true,
        phases = listOf(
            ProtocolPhase(
                name = "primeira",
                exercises = listOf(
                    ProtocolExercise(
                        name = "exercício de teste",
                        parameters = listOf(ExerciseParameter(ParameterKind.SERIES, "3 séries", listOf(other))),
                        evidence = Evidence(EvidenceLevel.NAO_INFORMADA),
                    ),
                ),
                advance = listOf(CitedText("critério de teste", listOf(ref))),
            ),
        ),
    )

    private fun problems(case: CaseBody) =
        ClinicalRules.problems(ClinicalRules.clean(ClinicalKind.CASO, ClinicalBody(case = case)))

    private fun problems(protocol: ProtocolBody) =
        ClinicalRules.problems(ClinicalRules.clean(ClinicalKind.PROTOCOLO, ClinicalBody(protocol = protocol)))

    @Test
    fun `caso e protocolo completos não têm pendência`() {
        assertThat(problems(case)).isEmpty()
        assertThat(problems(protocol)).isEmpty()
    }

    @Test
    fun `no caso, só dado inventado dispensa fonte, e relato não aceita dado inventado`() {
        val loose = case.steps[0].copy(facts = listOf(CaseFact("afirmação solta")))
        assertThat(problems(case.copy(steps = listOf(loose)))).anyMatch {
            it.contains("\"afirmação solta\" precisa de fonte")
        }
        assertThat(problems(case.copy(origin = CaseOrigin.RELATO)))
            .contains("Cite o relato de caso publicado, com a página.")
            .anyMatch { it.contains("não pode ter dado inventado") }
        assertThat(problems(case.copy(origin = null))).anyMatch { it.contains("fictício ou vem de um relato") }
    }

    @Test
    fun `decisão pede opção adequada, avaliação explicada e fonte em cada opção`() {
        fun with(options: List<CaseOption>) =
            problems(case.copy(steps = listOf(case.steps[0].copy(decision = CaseDecision("qual?", options = options)))))

        assertThat(with(listOf(option))).anyMatch { it.contains("pelo menos duas opções") }
        val weak = CaseOption(text = "opção B", rating = ChoiceRating.PARCIAL)
        assertThat(with(listOf(option.copy(rating = null), weak)))
            .anyMatch { it.contains("marque pelo menos uma opção como adequada") }
            .anyMatch { it.contains("diga se \"opção A\"") }
            .anyMatch { it.contains("explique a avaliação de \"opção B\"") }
            .anyMatch { it.contains("a explicação de \"opção B\" precisa de fonte") }
        assertThat(problems(case.copy(steps = listOf(case.steps[0].copy(decision = null)))))
            .anyMatch { it.contains("pelo menos uma decisão") }
    }

    @Test
    fun `no protocolo, o que a fonte não traz precisa ser dito, e a dose precisa de página`() {
        val silent = protocol.copy(
            contraindicationsMissing = false,
            evidence = Evidence(),
            phases = listOf(protocol.phases[0].copy(advance = emptyList()), protocol.phases[0].copy(name = "segunda")),
        )
        assertThat(problems(silent))
            .contains("Escreva as contraindicações, ou marque que a fonte não traz nenhuma.")
            .contains("Protocolo: diga o que a fonte fala da força da evidência.")
            .contains("Fase 1 (primeira): escreva o critério para avançar, ou marque que a fonte não define.")
        val loose = protocol.phases[0].exercises[0].copy(
            parameters = listOf(ExerciseParameter(ParameterKind.CARGA, "carga solta")),
            evidence = Evidence(EvidenceLevel.BAIXA),
        )
        assertThat(problems(protocol.copy(phases = listOf(protocol.phases[0].copy(exercises = listOf(loose))))))
            .anyMatch { it.contains("carga precisa de fonte e página") }
            .anyMatch { it.contains("a força da evidência precisa de fonte e página") }
        assertThat(problems(protocol.copy(guidelineId = "fonte-c"))).anyMatch {
            it.contains("Nada cita a fonte principal")
        }
    }

    @Test
    fun `identificador de fase e etapa sobrevive à edição, e repetido ganha outro`() {
        val phases = listOf(
            ProtocolPhase("fase-2", "a"),
            ProtocolPhase("", "b"),
            ProtocolPhase("fase-2", "c"),
        )
        val cleaned = ClinicalRules.clean(
            ClinicalKind.PROTOCOLO,
            ClinicalBody(protocol = ProtocolBody(phases = phases)),
        )
        assertThat(cleaned.protocol!!.phases.map { it.id }).containsExactly("fase-2", "fase-1", "fase-3")
        assertThat(ClinicalRules.clean(ClinicalKind.PROTOCOLO, cleaned)).isEqualTo(cleaned)
    }

    @Test
    fun `cada página citada aparece uma vez, com tudo que ela sustenta`() {
        val citations = ClinicalRules.citations(ClinicalBody(protocol = protocol))
        assertThat(citations.map { it.ref }).containsExactly(ref, other)
        assertThat(citations[0].uses).hasSize(3).contains("Condição: condição de teste")
        assertThat(citations[1].uses).containsExactly("Fase 1, exercício de teste, séries: 3 séries")
    }

    @Test
    fun `evidência só é limitada quando a fonte diz, e não quando ela não classifica`() {
        assertThat(EvidenceLevel.entries.filter { it.limited }).containsExactly(
            EvidenceLevel.BAIXA,
            EvidenceLevel.CONFLITANTE,
            EvidenceLevel.OPINIAO,
            EvidenceLevel.LACUNA,
        )
    }

    @Test
    fun `texto longo é cortado, porque o app resume e cita`() {
        val long = protocol.copy(condition = CitedText("a".repeat(5_000), listOf(ref)))
        val cleaned = ClinicalRules.clean(ClinicalKind.PROTOCOLO, ClinicalBody(protocol = long))
        assertThat(cleaned.protocol!!.condition!!.text).hasSize(ClinicalRules.MAX_TEXT)
    }
}
