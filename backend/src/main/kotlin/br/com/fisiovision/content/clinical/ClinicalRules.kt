package br.com.fisiovision.content.clinical

import br.com.fisiovision.content.CaseBody
import br.com.fisiovision.content.CaseDecision
import br.com.fisiovision.content.CaseOrigin
import br.com.fisiovision.content.CaseStage
import br.com.fisiovision.content.CaseStep
import br.com.fisiovision.content.ChoiceRating
import br.com.fisiovision.content.CitedText
import br.com.fisiovision.content.ClinicalKind
import br.com.fisiovision.content.ClinicalLinks
import br.com.fisiovision.content.Evidence
import br.com.fisiovision.content.EvidenceLevel
import br.com.fisiovision.content.ParameterKind
import br.com.fisiovision.content.ProtocolBody
import br.com.fisiovision.content.ProtocolExercise
import br.com.fisiovision.content.ProtocolPhase
import br.com.fisiovision.content.QuestionRef
import br.com.fisiovision.content.QuestionText

/**
 * Regras de caso e protocolo, sem banco: o que é cortado ao salvar, o que falta para publicar e que páginas
 * sustentam o quê. O limite de tamanho do texto existe porque o app cita e resume, não copia a fonte.
 */
internal object ClinicalRules {
    const val MAX_TITLE = 200
    const val MAX_TEXT = 800
    const val MAX_NAME = 200
    const val MAX_ITEMS = 30
    const val MAX_OPTIONS = 8
    const val MAX_LINKS = 50

    val STAGE_NAMES = mapOf(
        CaseStage.APRESENTACAO to "Apresentação",
        CaseStage.ANAMNESE to "Anamnese",
        CaseStage.EXAME to "Exame",
        CaseStage.HIPOTESE to "Hipótese",
        CaseStage.OBJETIVOS to "Objetivos",
        CaseStage.CONDUTA to "Conduta",
        CaseStage.REAVALIACAO to "Reavaliação",
    )

    private val PARAMETER_NAMES = mapOf(
        ParameterKind.POSICAO to "posição inicial",
        ParameterKind.EXECUCAO to "execução",
        ParameterKind.SERIES to "séries",
        ParameterKind.REPETICOES to "repetições",
        ParameterKind.DURACAO to "duração",
        ParameterKind.FREQUENCIA to "frequência",
        ParameterKind.DESCANSO to "descanso",
        ParameterKind.CARGA to "carga",
        ParameterKind.PROGRESSAO to "progressão",
        ParameterKind.REGRESSAO to "regressão",
        ParameterKind.EQUIPAMENTO to "equipamento",
        ParameterKind.ERRO_COMUM to "erro comum",
    )

    private fun String.cut(max: Int = MAX_TEXT) = trim().take(max)

    private fun String?.note(max: Int = MAX_TEXT) = this?.trim()?.take(max)?.ifEmpty { null }

    private fun List<QuestionRef>.tidy() = distinct().take(MAX_ITEMS)

    private fun List<String>.ids() = map { it.trim().take(200) }.filter { it.isNotEmpty() }.distinct().take(MAX_LINKS)

    private fun List<CitedText>.cleaned() = take(MAX_ITEMS).map { CitedText(it.text.cut(), it.refs.tidy()) }

    /** Mantém o identificador que já existe: o progresso de quem estuda aponta para ele entre versões. */
    private fun ids(prefix: String, given: List<String>): List<String> {
        val used = mutableSetOf<String>()
        var next = 1
        return given.map { raw ->
            var id = raw.trim().take(40)
            if (id.isEmpty() || id in used) {
                while ("$prefix$next" in used || given.any { it.trim() == "$prefix$next" }) next++
                id = "$prefix$next"
            }
            id.also { used += it }
        }
    }

    fun clean(kind: ClinicalKind, body: ClinicalBody): ClinicalBody = ClinicalBody(
        case = if (kind == ClinicalKind.CASO) cleanCase(body.case ?: CaseBody()) else null,
        protocol = if (kind == ClinicalKind.PROTOCOLO) cleanProtocol(body.protocol ?: ProtocolBody()) else null,
        links = ClinicalLinks(body.links.questionIds.ids(), body.links.diagramIds.ids(), body.links.itemIds.ids()),
    )

    private fun cleanCase(case: CaseBody): CaseBody {
        val steps = case.steps.take(MAX_ITEMS)
        val stepIds = ids("etapa-", steps.map { it.id })
        return CaseBody(
            origin = case.origin,
            originRefs = if (case.origin == CaseOrigin.RELATO) case.originRefs.tidy() else emptyList(),
            steps = steps.mapIndexed { i, step ->
                step.copy(
                    id = stepIds[i],
                    title = step.title.cut(MAX_NAME),
                    facts = step.facts.take(MAX_ITEMS).map { it.copy(text = it.text.cut(), refs = it.refs.tidy()) },
                    decision = step.decision?.let(::cleanDecision),
                    conceptIds = step.conceptIds.ids(),
                )
            },
            closing = case.closing.cleaned(),
        )
    }

    private fun cleanDecision(decision: CaseDecision) = decision.copy(
        question = decision.question.cut(),
        options = decision.options.take(MAX_OPTIONS).mapIndexed { i, option ->
            option.copy(
                key = "o${i + 1}",
                text = option.text.cut(),
                feedback = option.feedback.cut(),
                consequence = option.consequence.note(),
                refs = option.refs.tidy(),
            )
        },
    )

    private fun cleanEvidence(evidence: Evidence) =
        Evidence(evidence.level, evidence.grade.note(MAX_NAME), evidence.note.note(), evidence.refs.tidy())

    private fun cleanProtocol(protocol: ProtocolBody): ProtocolBody {
        val phases = protocol.phases.take(MAX_ITEMS)
        val phaseIds = ids("fase-", phases.map { it.id })
        val contraindications = protocol.contraindications.cleaned()
        return ProtocolBody(
            guidelineId = protocol.guidelineId.note(MAX_NAME),
            condition = protocol.condition?.let { CitedText(it.text.cut(), it.refs.tidy()) }
                ?.takeIf { it.text.isNotEmpty() || it.refs.isNotEmpty() },
            criteria = protocol.criteria.cleaned(),
            evidence = cleanEvidence(protocol.evidence),
            contraindications = contraindications,
            contraindicationsMissing = protocol.contraindicationsMissing && contraindications.isEmpty(),
            precautions = protocol.precautions.cleaned(),
            stop = protocol.stop.cleaned(),
            phases = phases.mapIndexed { i, phase -> cleanPhase(phase, phaseIds[i]) },
        )
    }

    private fun cleanPhase(phase: ProtocolPhase, id: String): ProtocolPhase {
        val exercises = phase.exercises.take(MAX_ITEMS)
        val exerciseIds = ids("exercicio-", exercises.map { it.id })
        val advance = phase.advance.cleaned()
        return ProtocolPhase(
            id = id,
            name = phase.name.cut(MAX_NAME),
            goals = phase.goals.cleaned(),
            exercises = exercises.mapIndexed { i, exercise ->
                ProtocolExercise(
                    id = exerciseIds[i],
                    name = exercise.name.cut(MAX_NAME),
                    parameters = exercise.parameters.take(MAX_ITEMS).map {
                        it.copy(text = it.text.cut(), refs = it.refs.tidy())
                    },
                    evidence = cleanEvidence(exercise.evidence),
                    conceptIds = exercise.conceptIds.ids(),
                    videoId = exercise.videoId.note(MAX_NAME),
                )
            },
            advance = advance,
            advanceMissing = phase.advanceMissing && advance.isEmpty(),
        )
    }

    /** O que falta para a revisão, em frases para o dono. */
    fun problems(body: ClinicalBody): List<String> =
        (body.case?.let(::caseProblems) ?: body.protocol?.let(::protocolProblems) ?: listOf("Conteúdo vazio."))
            .distinct()

    private fun caseProblems(case: CaseBody): List<String> = buildList {
        when (case.origin) {
            null -> add("Diga se o caso é fictício ou vem de um relato publicado.")

            CaseOrigin.RELATO -> {
                if (case.originRefs.isEmpty()) add("Cite o relato de caso publicado, com a página.")
                if (case.steps.any { step -> step.facts.any { it.invented } }) {
                    add("Caso tirado de relato não pode ter dado inventado: cite a página ou mude a origem.")
                }
            }

            CaseOrigin.FICTICIO -> Unit
        }
        if (case.steps.isEmpty()) add("Crie pelo menos uma etapa.")
        if (case.steps.isNotEmpty() && case.steps.none { it.decision != null }) {
            add("O caso precisa de pelo menos uma decisão para quem estuda.")
        }
        case.steps.forEachIndexed { i, step ->
            val name = "Etapa ${i + 1} (${stepName(step)})"
            if (step.facts.isEmpty() && step.decision == null) add("$name: está vazia.")
            step.facts.forEach { fact ->
                if (fact.text.isEmpty()) add("$name: há informação sem texto.")
                if (fact.text.isNotEmpty() && !fact.invented && fact.refs.isEmpty()) {
                    add("$name: \"${short(fact.text)}\" precisa de fonte e página.")
                }
            }
            step.decision?.let { addAll(decisionProblems(name, it)) }
        }
        addAll(citedProblems("Fechamento", case.closing))
    }

    private fun decisionProblems(name: String, decision: CaseDecision): List<String> = buildList {
        if (decision.question.isEmpty()) add("$name: escreva a pergunta da decisão.")
        if (decision.options.size < 2) add("$name: a decisão precisa de pelo menos duas opções.")
        if (decision.options.any { it.text.isEmpty() }) add("$name: há opção sem texto.")
        val texts = decision.options.map { QuestionText.normalize(it.text) }.filter(String::isNotEmpty)
        if (texts.size != texts.toSet().size) add("$name: há opções repetidas.")
        if (decision.options.isNotEmpty() && decision.options.none { it.rating == ChoiceRating.ADEQUADA }) {
            add("$name: marque pelo menos uma opção como adequada.")
        }
        decision.options.filter { it.text.isNotEmpty() }.forEach { option ->
            val label = "\"${short(option.text)}\""
            if (option.rating == null) add("$name: diga se $label é adequada, parcial ou inadequada.")
            if (option.feedback.isEmpty()) add("$name: explique a avaliação de $label.")
            if (option.refs.isEmpty()) add("$name: a explicação de $label precisa de fonte e página.")
        }
    }

    private fun protocolProblems(protocol: ProtocolBody): List<String> = buildList {
        if (protocol.guidelineId == null) {
            add("Escolha a diretriz ou fonte principal do protocolo.")
        } else if (refs(ClinicalBody(protocol = protocol)).none { it.sourceId == protocol.guidelineId }) {
            add("Nada cita a fonte principal: cite nela a página de onde o protocolo vem.")
        }
        if (protocol.condition == null) {
            add("Diga para que condição a fonte descreve o protocolo.")
        } else {
            addAll(citedProblems("Condição", listOf(protocol.condition)))
        }
        addAll(evidenceProblems("Protocolo", protocol.evidence))
        addAll(citedProblems("Critérios de inclusão e exclusão", protocol.criteria))
        addAll(citedProblems("Contraindicações", protocol.contraindications))
        if (protocol.contraindications.isEmpty() && !protocol.contraindicationsMissing) {
            add("Escreva as contraindicações, ou marque que a fonte não traz nenhuma.")
        }
        addAll(citedProblems("Precauções", protocol.precautions))
        addAll(citedProblems("Sinais para interromper", protocol.stop))
        if (protocol.phases.isEmpty()) add("Crie pelo menos uma fase.")
        protocol.phases.forEachIndexed { i, phase ->
            val name = "Fase ${i + 1}" + if (phase.name.isEmpty()) "" else " (${short(phase.name)})"
            if (phase.name.isEmpty()) add("$name: dê um nome.")
            addAll(citedProblems("$name, objetivos", phase.goals))
            if (phase.exercises.isEmpty()) add("$name: inclua pelo menos um exercício.")
            phase.exercises.forEach { addAll(exerciseProblems(name, it)) }
            addAll(citedProblems("$name, critério para avançar", phase.advance))
            if (i < protocol.phases.lastIndex && phase.advance.isEmpty() && !phase.advanceMissing) {
                add("$name: escreva o critério para avançar, ou marque que a fonte não define.")
            }
        }
    }

    private fun exerciseProblems(phase: String, exercise: ProtocolExercise): List<String> = buildList {
        val name = "$phase, ${if (exercise.name.isEmpty()) "exercício sem nome" else short(exercise.name)}"
        if (exercise.name.isEmpty()) add("$phase: há exercício sem nome.")
        if (exercise.parameters.isEmpty()) add("$name: inclua pelo menos um parâmetro da fonte.")
        exercise.parameters.forEach {
            val parameter = PARAMETER_NAMES.getValue(it.kind)
            if (it.text.isEmpty()) add("$name: $parameter está sem texto.")
            if (it.text.isNotEmpty() && it.refs.isEmpty()) add("$name: $parameter precisa de fonte e página.")
        }
        addAll(evidenceProblems(name, exercise.evidence))
    }

    private fun evidenceProblems(name: String, evidence: Evidence): List<String> = buildList {
        when {
            evidence.level == null -> add("$name: diga o que a fonte fala da força da evidência.")

            evidence.level != EvidenceLevel.NAO_INFORMADA && evidence.refs.isEmpty() ->
                add("$name: a força da evidência precisa de fonte e página.")

            evidence.note != null && evidence.refs.isEmpty() ->
                add("$name: a observação sobre a evidência precisa de fonte e página.")
        }
    }

    private fun citedProblems(name: String, texts: List<CitedText>): List<String> = buildList {
        texts.forEach {
            if (it.text.isEmpty()) add("$name: há item sem texto.")
            if (it.text.isNotEmpty() && it.refs.isEmpty()) {
                add("$name: \"${short(it.text)}\" precisa de fonte e página.")
            }
        }
    }

    fun refs(body: ClinicalBody): List<QuestionRef> = uses(body).map { it.first }

    /** Cada página citada, na ordem em que aparece, com tudo que ela sustenta. */
    fun citations(body: ClinicalBody): List<CitationUse> =
        uses(body).groupBy({ it.first }) { it.second }.map { (ref, uses) -> CitationUse(ref, uses.distinct()) }

    fun conceptIds(body: ClinicalBody): List<String> = (
        body.case?.steps.orEmpty().flatMap { it.conceptIds } +
            body.protocol?.phases.orEmpty().flatMap { phase -> phase.exercises.flatMap { it.conceptIds } }
        ).distinct()

    fun videoIds(body: ClinicalBody): List<String> =
        body.protocol?.phases.orEmpty().flatMap { phase -> phase.exercises.mapNotNull { it.videoId } }.distinct()

    private fun uses(body: ClinicalBody): List<Pair<QuestionRef, String>> = buildList {
        fun cite(refs: List<QuestionRef>, what: String) = refs.forEach { add(it to what) }
        fun cite(place: String, texts: List<CitedText>) = texts.forEach { cite(it.refs, "$place: ${short(it.text)}") }
        fun cite(place: String, evidence: Evidence) =
            cite(evidence.refs, "$place, evidência: ${short(evidence.note ?: evidence.grade ?: "classificação")}")

        body.case?.let { case ->
            cite(case.originRefs, "Relato de caso de onde a história vem")
            case.steps.forEachIndexed { i, step ->
                val name = "Etapa ${i + 1} (${stepName(step)})"
                step.facts.forEach { cite(it.refs, "$name: ${short(it.text)}") }
                step.decision?.options?.forEach { cite(it.refs, "$name, opção \"${short(it.text)}\"") }
            }
            cite("Fechamento", case.closing)
        }
        body.protocol?.let { protocol ->
            cite("Condição", listOfNotNull(protocol.condition))
            cite("Protocolo", protocol.evidence)
            cite("Critérios de inclusão e exclusão", protocol.criteria)
            cite("Contraindicações", protocol.contraindications)
            cite("Precauções", protocol.precautions)
            cite("Sinais para interromper", protocol.stop)
            protocol.phases.forEachIndexed { i, phase ->
                val name = "Fase ${i + 1}"
                cite("$name, objetivos", phase.goals)
                phase.exercises.forEach { exercise ->
                    val place = "$name, ${short(exercise.name)}"
                    exercise.parameters.forEach {
                        cite(it.refs, "$place, ${PARAMETER_NAMES.getValue(it.kind)}: ${short(it.text)}")
                    }
                    cite(place, exercise.evidence)
                }
                cite("$name, critério para avançar", phase.advance)
            }
        }
    }

    private fun stepName(step: CaseStep) = step.title.ifEmpty { STAGE_NAMES.getValue(step.stage) }

    private fun short(text: String) = if (text.length <= 80) text else text.take(79).trimEnd() + "…"
}
