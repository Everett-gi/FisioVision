import type {
  CaseBody,
  CaseIntro,
  CaseStep,
  ChoiceTally,
  ProtocolView,
  RunStep,
  RunView,
} from '../api/client'
import type { components } from '../api/schema'
import { hashCode, shuffledLike } from './spread'
import {
  broken,
  type ClinicalSnapshot,
  conflict,
  type LatePhase,
  missing,
  type PackedClinical,
  type RunCopy,
  stampOf,
} from './types'

type CaseSummary = components['schemas']['CaseSummary']
type ProtocolSummary = components['schemas']['ProtocolSummary']
type PhaseLine = components['schemas']['PhaseLine']

/* Casos e protocolos sem internet: as regras de `CaseRuns.kt` e `Protocols.kt`. */
const LIMITED = new Set(['BAIXA', 'CONFLITANTE', 'OPINIAO', 'LACUNA'])

const decisions = (body: CaseBody) => body.steps.filter((step) => step.decision).length

export class Clinical {
  private readonly runs: Map<string, RunCopy>
  private readonly phases: Map<string, PhaseLine>
  private readonly cases: PackedClinical[]
  private readonly protocols: PackedClinical[]
  private readonly old: PackedClinical[]

  constructor(
    items: PackedClinical[],
    private readonly notices: Record<string, string>,
    copy: ClinicalSnapshot,
    private readonly now: () => number,
  ) {
    this.cases = items.filter(({ item }) => item.kind === 'CASO')
    this.protocols = items.filter(({ item }) => item.kind === 'PROTOCOLO')
    this.old = copy.versions
    this.runs = new Map(copy.runs.map((run) => [run.id, run]))
    this.phases = new Map(copy.phases.map((p) => [`${p.protocolId}/${p.phaseId}`, p]))
  }

  applyRun(run: RunCopy) {
    this.runs.set(run.id, run)
  }

  applyPhase({ protocolId, phaseId, studied, at }: LatePhase) {
    const key = `${protocolId}/${phaseId}`
    const number = this.protocols.find(({ item }) => item.id === protocolId)?.item.number ?? 1
    if (studied) this.phases.set(key, { protocolId, phaseId, number, studiedAt: at })
    else this.phases.delete(key)
  }

  private published(list: PackedClinical[], id: string, code: string, message: string) {
    const found = list.find(({ item }) => item.id === id)
    if (!found) throw missing(code, message)
    return found
  }

  private case(id: string) {
    const found = this.published(this.cases, id, 'CASO_NAO_ENCONTRADO', 'Este caso não está no ar.')
    return { ...found, body: found.item.case as CaseBody }
  }

  private version({ caseId, number }: RunCopy) {
    const found = [...this.cases, ...this.old].find(
      ({ item }) => item.id === caseId && item.number === number,
    )
    if (!found) throw missing('CASO_FORA_DO_APARELHO', 'Este percurso precisa de internet para abrir.')
    return { ...found, body: found.item.case as CaseBody }
  }

  private mine = (caseId: string) =>
    [...this.runs.values()]
      .filter((run) => run.caseId === caseId)
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))

  list(): CaseSummary[] {
    return this.cases.map(({ item }) => {
      const body = item.case as CaseBody
      const mine = this.mine(item.id)
      return {
        id: item.id,
        title: item.title,
        summary: item.summary,
        regionId: item.regionId,
        origin: body.origin ?? 'FICTICIO',
        steps: body.steps.length,
        decisions: decisions(body),
        openRunId: mine.find((run) => !run.finishedAt)?.id,
        finishedRuns: mine.filter((run) => run.finishedAt).length,
      }
    })
  }

  intro(caseId: string): CaseIntro {
    const { item, body } = this.case(caseId)
    return {
      id: item.id,
      notice: this.notices.CASO ?? '',
      number: item.number,
      title: item.title,
      summary: item.summary,
      objective: item.objective,
      regionId: item.regionId,
      origin: body.origin ?? 'FICTICIO',
      originRefs: body.originRefs,
      steps: body.steps.length,
      decisions: decisions(body),
      review: item.review,
      publishedAt: item.publishedAt,
      runs: this.mine(caseId)
        .slice(0, 20)
        .map((run) => ({
          id: run.id,
          number: run.number,
          startedAt: run.startedAt,
          finishedAt: run.finishedAt,
          tally: tally(this.version(run).body, run),
        })),
    }
  }

  start(caseId: string, id: string): RunCopy {
    const known = this.runs.get(id)
    if (known) return known
    const { item } = this.case(caseId)
    return { id, caseId, number: item.number, startedAt: stampOf(this.now()), answers: [] }
  }

  private own(id: string): RunCopy {
    const run = this.runs.get(id)
    if (!run) throw missing('PERCURSO_NAO_ENCONTRADO', 'Este percurso não existe.')
    return run
  }

  answer(id: string, stepId: string, choices: string[]): RunCopy {
    const run = this.own(id)
    const { body } = this.version(run)
    const step = body.steps.find((s) => s.id === stepId)
    if (!step) throw missing('ETAPA_NAO_ENCONTRADA', 'Este caso não tem essa etapa.')
    const chosen = [...new Set(choices)].sort()
    const given = run.answers.find((a) => a.stepId === stepId)
    if (given) {
      if (JSON.stringify([...given.choices].sort()) === JSON.stringify(chosen)) return run
      throw conflict('JA_RESPONDIDA', 'A decisão fica registrada quando você confirma.')
    }
    const current = body.steps.find((s) => !run.answers.some((a) => a.stepId === s.id))
    if (current?.id !== stepId) throw broken('ETAPA_FORA_DE_ORDEM', 'Termine a etapa atual antes de seguir.')
    check(step, chosen)
    const at = stampOf(this.now())
    return {
      ...run,
      answers: [...run.answers, { stepId, choices: chosen, answeredAt: at }],
      finishedAt: body.steps.at(-1)?.id === stepId ? at : run.finishedAt,
    }
  }

  view(id: string): RunView {
    const run = this.own(id)
    const { item, body, extras } = this.version(run)
    const visible = body.steps.slice(0, run.answers.length + 1)
    const concepts = new Set(visible.flatMap((step) => step.conceptIds))
    const finished = Boolean(run.finishedAt)
    return {
      id: run.id,
      caseId: run.caseId,
      notice: this.notices.CASO ?? '',
      number: run.number,
      title: item.title,
      origin: body.origin ?? 'FICTICIO',
      originRefs: body.originRefs,
      startedAt: run.startedAt,
      finishedAt: run.finishedAt,
      totalSteps: body.steps.length,
      steps: visible.map((step, i) => stepView(run, step, i + 1)),
      tally: tally(body, run),
      review: item.review,
      closing: finished ? body.closing : [],
      extras: {
        ...extras,
        structures: extras.structures.filter((s) => concepts.has(s.conceptId)),
        ...(finished ? {} : { questionIds: [], diagrams: [], cases: [], protocols: [] }),
      },
    }
  }

  protocolList(): ProtocolSummary[] {
    return this.protocols.map(({ item }) => {
      const body = item.protocol as ProtocolView['body']
      return {
        id: item.id,
        title: item.title,
        summary: item.summary,
        regionId: item.regionId,
        guidelineId: body.guidelineId ?? '',
        evidence: body.evidence.level ?? 'NAO_INFORMADA',
        limitedEvidence: limited(body),
        phases: body.phases.length,
        studiedPhases: body.phases.filter((p) => this.phases.has(`${item.id}/${p.id}`)).length,
      }
    })
  }

  protocol(id: string): ProtocolView {
    const { item, extras } = this.published(
      this.protocols,
      id,
      'PROTOCOLO_NAO_ENCONTRADO',
      'Este protocolo não está no ar.',
    )
    const body = item.protocol as ProtocolView['body']
    return {
      id: item.id,
      notice: this.notices.PROTOCOLO ?? '',
      number: item.number,
      title: item.title,
      summary: item.summary,
      objective: item.objective,
      regionId: item.regionId,
      limitedEvidence: limited(body),
      body,
      extras,
      review: item.review,
      publishedAt: item.publishedAt,
      progress: [...this.phases.values()]
        .filter((p) => p.protocolId === id)
        .map(({ phaseId, number, studiedAt }) => ({ phaseId, number, studiedAt })),
    }
  }

  mark(protocolId: string, phaseId: string, studied: boolean): LatePhase {
    const { body } = this.protocol(protocolId)
    if (!body.phases.some((p) => p.id === phaseId))
      throw missing('FASE_NAO_ENCONTRADA', 'Este protocolo não tem essa fase.')
    return { protocolId, phaseId, studied, at: stampOf(this.now()) }
  }
}

const limited = (body: ProtocolView['body']) =>
  LIMITED.has(body.evidence.level ?? '') ||
  body.phases.some((phase) => phase.exercises.some((e) => LIMITED.has(e.evidence.level ?? '')))

function check(step: CaseStep, chosen: string[]) {
  const { decision } = step
  if (decision && chosen.length === 0) throw broken('ESCOLHA_VAZIA', 'Escolha uma opção antes de confirmar.')
  const valid = decision
    ? (decision.multiple || chosen.length === 1) &&
      chosen.every((key) => decision.options.some((o) => o.key === key))
    : chosen.length === 0
  if (!valid) throw broken('ESCOLHA_INVALIDA', 'Esta escolha não serve para esta etapa.')
}

function tally(body: CaseBody, run: RunCopy): ChoiceTally {
  const count = { ADEQUADA: 0, PARCIAL: 0, INADEQUADA: 0 }
  for (const step of body.steps) {
    const chosen = run.answers.find((a) => a.stepId === step.id)?.choices ?? []
    for (const option of step.decision?.options ?? [])
      if (option.rating && chosen.includes(option.key ?? '')) count[option.rating]++
  }
  return { adequate: count.ADEQUADA, partial: count.PARCIAL, inadequate: count.INADEQUADA }
}

function stepView(run: RunCopy, step: CaseStep, position: number): RunStep {
  const given = run.answers.find((a) => a.stepId === step.id)
  const { decision } = step
  // A mesma ordem do servidor: a opção não troca de lugar quando a internet vai ou volta.
  const options = decision ? shuffledLike(decision.options, hashCode(`${run.id}/${step.id}`)) : []
  return {
    id: step.id ?? '',
    position,
    stage: step.stage,
    title: step.title || undefined,
    facts: step.facts,
    conceptIds: step.conceptIds,
    answeredAt: given?.answeredAt,
    decision: decision && {
      question: decision.question,
      multiple: decision.multiple ?? false,
      options: options.map((o) => ({ key: o.key ?? '', text: o.text })),
      chosen: given?.choices ?? [],
      feedback: given
        ? options.map((o) => ({
            key: o.key ?? '',
            rating: o.rating ?? 'PARCIAL',
            feedback: o.feedback,
            consequence: o.consequence,
            refs: o.refs,
          }))
        : [],
    },
  }
}
