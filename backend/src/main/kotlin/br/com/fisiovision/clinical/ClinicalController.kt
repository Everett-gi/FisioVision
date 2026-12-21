package br.com.fisiovision.clinical

import br.com.fisiovision.identity.CurrentUser
import jakarta.validation.Valid
import jakarta.validation.constraints.Pattern
import jakarta.validation.constraints.Size
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PathVariable
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.PutMapping
import org.springframework.web.bind.annotation.RequestBody
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RestController

data class StartRun(@field:Pattern(regexp = "^[A-Za-z0-9-]{8,64}$") val id: String)

data class StepAnswer(@field:Size(max = 20) val choices: List<String>)

data class PhaseMark(val studied: Boolean)

/** Casos de quem está logado. Pedem conta porque guardam o percurso; nenhum endpoint recebe outra pessoa. */
@RestController
@RequestMapping("/api/v1/cases")
class CaseController(private val runs: CaseRunService) {
    @GetMapping
    fun list(user: CurrentUser): List<CaseSummary> = runs.list(user.id)

    @GetMapping("/{id}")
    fun case(user: CurrentUser, @PathVariable id: String): CaseIntro = runs.intro(user.id, id)

    @PostMapping("/{id}/runs")
    fun start(user: CurrentUser, @PathVariable id: String, @Valid @RequestBody body: StartRun): RunView =
        runs.start(user.id, id, body.id)

    @GetMapping("/runs/{runId}")
    fun run(user: CurrentUser, @PathVariable runId: String): RunView = runs.view(user.id, runId)

    @PutMapping("/runs/{runId}/steps/{stepId}")
    fun answer(
        user: CurrentUser,
        @PathVariable runId: String,
        @PathVariable stepId: String,
        @Valid @RequestBody body: StepAnswer,
    ): RunView = runs.answer(user.id, runId, stepId, body.choices)
}

/** Protocolos pedem conta de propósito: aberto na internet, um protocolo vira receita para paciente. */
@RestController
@RequestMapping("/api/v1/protocols")
class ProtocolController(private val protocols: ProtocolService) {
    @GetMapping
    fun list(user: CurrentUser): List<ProtocolSummary> = protocols.list(user.id)

    @GetMapping("/{id}")
    fun protocol(user: CurrentUser, @PathVariable id: String): ProtocolView = protocols.view(user.id, id)

    @PutMapping("/{id}/phases/{phaseId}")
    fun mark(
        user: CurrentUser,
        @PathVariable id: String,
        @PathVariable phaseId: String,
        @RequestBody body: PhaseMark,
    ): ProtocolView = protocols.mark(user.id, id, phaseId, body.studied)
}
