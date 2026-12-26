import type {
  Attempt,
  AttemptMode,
  AttemptSummary,
  Feedback,
  QuizOverview,
  QuizResponse,
  QuizStats,
  StudentQuestion,
} from '../api/client'
import type { components } from '../api/schema'
import { shuffled } from './spread'
import {
  type AssessmentSnapshot,
  type AttemptCopy,
  type AttemptLine,
  type BankQuestion,
  broken,
  conflict,
  groupBy,
  missing,
  type QuestionFilter,
  type QuizPlan,
  stampOf,
} from './types'

type StartAttempt = components['schemas']['StartAttempt']

/*
 * Questões e simulados sem internet: as regras de `Attempts.kt`, `Grader.kt` e `AssessmentInsights.kt`. A correção daqui
 * serve para a pessoa estudar na hora; ao enviar, o servidor corrige de novo, e a nota dele é a que fica.
 */
const NO_REGION = 'sem-regiao'
const GRACE = 5_000
const MAX_TEXT = 200

/** Sem acento, sem caixa, sem pontuação, espaços únicos: igual a `QuestionText.normalize`. */
export const normalize = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()

const sameSet = (a: readonly string[], b: readonly string[]) =>
  new Set(a).size === new Set(b).size && a.every((x) => b.includes(x))

/** Só a parte que o tipo usa, em forma fixa. Nulo quando a resposta não serve para a questão. */
export function canonical(question: BankQuestion, response: QuizResponse): QuizResponse | null {
  const keys = question.body.choices.map((c) => c.key ?? '')
  const choices = response.choices ?? []
  switch (question.type) {
    case 'ESCOLHA_UNICA':
      return choices.length === 1 && keys.includes(choices[0] ?? '') ? { choices: [...choices] } : null
    case 'ESCOLHA_MULTIPLA': {
      const chosen = [...new Set(choices)]
      return chosen.length > 0 && chosen.every((c) => keys.includes(c)) ? { choices: chosen.sort() } : null
    }
    case 'ORDENACAO':
      return choices.length === keys.length && sameSet(choices, keys) ? { choices: [...choices] } : null
    case 'VERDADEIRO_FALSO':
      return typeof response.truth === 'boolean' ? { truth: response.truth } : null
    case 'ASSOCIACAO': {
      const pairs = question.body.pairs.map((p) => p.key ?? '')
      const matches = Object.entries(response.matches ?? {})
      const valid = matches.length > 0 && matches.every(([l, r]) => pairs.includes(l) && pairs.includes(r))
      return valid ? { matches: Object.fromEntries(matches.sort(([a], [b]) => (a < b ? -1 : 1))) } : null
    }
    case 'RESPOSTA_CURTA': {
      const text = response.text?.trim() ?? ''
      return text && text.length <= MAX_TEXT ? { text } : null
    }
  }
}

/** Certa ou errada inteira, sem nota parcial. */
export function isRight({ type, body }: BankQuestion, response: QuizResponse): boolean {
  switch (type) {
    case 'ESCOLHA_UNICA':
    case 'ESCOLHA_MULTIPLA':
      return sameSet(
        response.choices ?? [],
        body.choices.filter((c) => c.correct).map((c) => c.key ?? ''),
      )
    case 'ORDENACAO':
      return JSON.stringify(response.choices) === JSON.stringify(body.choices.map((c) => c.key))
    case 'VERDADEIRO_FALSO':
      return typeof response.truth === 'boolean' && response.truth === body.statementTrue
    case 'ASSOCIACAO':
      return body.pairs.length > 0 && body.pairs.every((p) => response.matches?.[p.key ?? ''] === p.key)
    case 'RESPOSTA_CURTA':
      return Boolean(response.text) && body.accepted.map(normalize).includes(normalize(response.text ?? ''))
  }
}

/** A ordem na tela. Ordenação e associação nunca começam já na ordem certa. */
function layout({ type, body }: BankQuestion): Pick<AttemptLine, 'choices' | 'rights'> {
  const mixed = (keys: string[]) => {
    let shown = shuffled(keys)
    while (keys.length > 1 && shown.every((key, i) => key === keys[i])) shown = shuffled(keys)
    return shown
  }
  const choices = body.choices.map((c) => c.key ?? '')
  if (type === 'ESCOLHA_UNICA' || type === 'ESCOLHA_MULTIPLA')
    return { choices: shuffled(choices), rights: [] }
  if (type === 'ORDENACAO') return { choices: mixed(choices), rights: [] }
  if (type === 'ASSOCIACAO') return { choices: [], rights: mixed(body.pairs.map((p) => p.key ?? '')) }
  return { choices: [], rights: [] }
}

const inFilter = (filter: QuestionFilter) => (question: BankQuestion) =>
  (!filter.type || question.type === filter.type) &&
  (!filter.difficulty || question.difficulty === filter.difficulty) &&
  (!filter.regionId || (question.regionId ?? NO_REGION) === filter.regionId) &&
  (!filter.topicId || question.topicIds.includes(filter.topicId) || question.regionId === filter.topicId) &&
  (!filter.sourceId || question.sources.some((s) => s.sourceId === filter.sourceId)) &&
  (!filter.conceptId || question.conceptId === filter.conceptId)

const versionKey = (id: string, number: number) => `${id}#${number}`

interface Graded {
  questionId: string
  number: number
  correct: boolean
  answered: boolean
  at: string
}

export class Quiz {
  private readonly attempts: Map<string, AttemptCopy>
  private readonly versions: Map<string, BankQuestion>
  private readonly live: Map<string, BankQuestion>

  constructor(
    private readonly questions: BankQuestion[],
    private readonly quizzes: QuizPlan[],
    private readonly copy: AssessmentSnapshot,
    private readonly now: () => number,
  ) {
    this.attempts = new Map(copy.attempts.map((a) => [a.id, a]))
    this.live = new Map(questions.map((q) => [q.id, q]))
    this.versions = new Map([...copy.versions, ...questions].map((q) => [versionKey(q.id, q.number), q]))
  }

  apply(attempt: AttemptCopy) {
    this.attempts.set(attempt.id, attempt)
  }

  private own(id: string): AttemptCopy {
    const attempt = this.attempts.get(id)
    if (!attempt) throw missing('TENTATIVA_NAO_ENCONTRADA', 'Esta tentativa não existe.')
    return this.expired(attempt)
  }

  private questionOf(line: AttemptLine): BankQuestion {
    const question = this.versions.get(versionKey(line.questionId, line.number))
    if (!question) throw missing('QUESTAO_FORA_DO_APARELHO', 'Esta questão precisa de internet para abrir.')
    return question
  }

  /** Prova com o tempo vencido fecha sozinha, na hora do prazo. */
  private expired(attempt: AttemptCopy): AttemptCopy {
    const deadline = attempt.deadlineAt ? Date.parse(attempt.deadlineAt) : Number.POSITIVE_INFINITY
    if (attempt.finishedAt || this.now() < deadline + GRACE) return attempt
    return this.closed(attempt, 'TEMPO', deadline)
  }

  private closed(attempt: AttemptCopy, finishReason: 'ALUNO' | 'TEMPO', at: number): AttemptCopy {
    const questions = attempt.questions.map((line) => ({
      ...line,
      correct: Boolean(line.response) && isRight(this.questionOf(line), line.response ?? {}),
    }))
    return {
      ...attempt,
      questions,
      finishReason,
      finishedAt: stampOf(at),
      correct: questions.filter((line) => line.correct).length,
    }
  }

  /** Começa a tentativa e devolve como ela fica guardada. Repetir o começo devolve a mesma. */
  start(body: StartAttempt): AttemptCopy {
    const known = this.attempts.get(body.id)
    if (known) return known
    const plan = body.quizId ? this.quizzes.find((q) => q.id === body.quizId) : undefined
    if (body.quizId && !plan) throw missing('SIMULADO_NAO_ENCONTRADO', 'Este simulado não está no ar.')
    const mode: AttemptMode = plan ? 'PROVA' : (body.mode ?? 'ESTUDO')
    const { regionId, topicId, type, difficulty, sourceId, conceptId } = body
    const filters: QuestionFilter = { regionId, topicId, type, difficulty, sourceId, conceptId }
    const picked = plan
      ? plan.questionIds.flatMap((id) => this.live.get(id) ?? [])
      : this.pick(filters, body.questionIds ?? [], body.onlyMissed === true, body.count ?? 10)
    if (picked.length === 0) {
      throw broken(
        'SEM_QUESTOES',
        plan
          ? 'Este simulado está sem questões no ar.'
          : `Nenhuma questão ${body.onlyMissed ? 'errada para refazer' : 'publicada'} com esses filtros.`,
      )
    }
    const now = this.now()
    const minutes = plan ? plan.timeLimitMin : body.timeLimitMin
    return {
      id: body.id,
      title: plan?.title ?? (body.onlyMissed ? 'Refazer as erradas' : 'Prática rápida'),
      mode,
      quizId: plan?.id,
      filters: plan ? undefined : filters,
      startedAt: stampOf(now),
      deadlineAt: minutes ? stampOf(now + minutes * 60_000) : undefined,
      questions: picked.map((question, i) => ({
        position: i + 1,
        questionId: question.id,
        number: question.number,
        ...layout(question),
      })),
    }
  }

  private pick(filter: QuestionFilter, ids: string[], onlyMissed: boolean, count: number): BankQuestion[] {
    let pool = ids.length > 0 ? ids.flatMap((id) => this.live.get(id) ?? []) : this.within(filter)
    if (onlyMissed) {
      const missed = this.missed()
      pool = pool.filter((q) => missed.has(q.id))
    }
    const seen = new Set(this.copy.seen)
    for (const attempt of this.attempts.values())
      for (const line of attempt.questions) seen.add(line.questionId)
    const mixed = shuffled(pool)
    return [...mixed.filter((q) => !seen.has(q.id)), ...mixed.filter((q) => seen.has(q.id))].slice(0, count)
  }

  private within = (filter: QuestionFilter) => this.questions.filter(inFilter(filter))

  answer(id: string, position: number, response: QuizResponse | null): AttemptCopy {
    const attempt = this.own(id)
    if (attempt.finishedAt) {
      throw attempt.finishReason === 'TEMPO'
        ? conflict('TEMPO_ESGOTADO', 'O tempo desta prova acabou.')
        : conflict('TENTATIVA_FINALIZADA', 'Esta tentativa já foi finalizada.')
    }
    const line = attempt.questions.find((q) => q.position === position)
    if (!line) throw missing('QUESTAO_NAO_ENCONTRADA', 'Esta tentativa não tem essa questão.')
    const question = this.questionOf(line)
    const given = response && canonical(question, response)
    if (response && !given) throw broken('RESPOSTA_INVALIDA', 'Esta resposta não serve para esta questão.')
    if (attempt.mode === 'ESTUDO') {
      if (line.response) {
        const kept = canonical(question, line.response)
        if (JSON.stringify(kept) === JSON.stringify(given)) return attempt
        throw conflict('JA_RESPONDIDA', 'No modo estudo a resposta fica gravada quando você confere.')
      }
      if (!given) throw broken('RESPOSTA_VAZIA', 'Escolha uma resposta antes de conferir.')
    }
    const next: AttemptLine = {
      ...line,
      response: given ?? undefined,
      answeredAt: given ? stampOf(this.now()) : undefined,
      correct: attempt.mode === 'ESTUDO' && given ? isRight(question, given) : undefined,
    }
    return { ...attempt, questions: attempt.questions.map((q) => (q === line ? next : q)) }
  }

  finish(id: string): AttemptCopy {
    const attempt = this.own(id)
    return attempt.finishedAt ? attempt : this.closed(attempt, 'ALUNO', this.now())
  }

  view(id: string): Attempt {
    const attempt = this.own(id)
    const finished = Boolean(attempt.finishedAt)
    const questions = attempt.questions.map((line) => {
      const shown = finished || (attempt.mode === 'ESTUDO' && Boolean(line.response))
      return this.student(line, shown)
    })
    const regions = finished
      ? [...groupBy(questions, (q) => q.regionId ?? NO_REGION)]
          .map(([key, list]) => ({
            key,
            answered: list.length,
            correct: list.filter((q) => q.feedback?.correct).length,
          }))
          .sort((a, b) => (a.key < b.key ? -1 : 1))
      : []
    return {
      ...this.summary(attempt),
      filters: attempt.filters,
      now: stampOf(this.now()),
      questions,
      regions,
    }
  }

  question(id: string, position: number): StudentQuestion {
    const question = this.view(id).questions[position - 1]
    if (!question) throw missing('QUESTAO_NAO_ENCONTRADA', 'Esta tentativa não tem essa questão.')
    return question
  }

  private student(line: AttemptLine, shown: boolean): StudentQuestion {
    const question = this.questionOf(line)
    const { body } = question
    const text = (key: string) => body.choices.find((c) => c.key === key)?.text ?? ''
    const right = (key: string) => body.pairs.find((p) => p.key === key)?.right ?? ''
    return {
      position: line.position,
      type: question.type,
      stem: body.stem,
      choices: line.choices.map((key) => ({ key, text: text(key) })),
      lefts: body.pairs.map((p) => ({ key: p.key ?? '', text: p.left })),
      rights: line.rights.map((key) => ({ key, text: right(key) })),
      conceptId: question.conceptId,
      structure: question.structure,
      regionId: question.regionId,
      response: line.response,
      answeredAt: line.answeredAt,
      feedback: shown ? feedbackOf(question, line.response ?? undefined) : undefined,
    }
  }

  private summary(attempt: AttemptCopy): AttemptSummary {
    const { id, title, mode, quizId, startedAt, deadlineAt, finishedAt, finishReason, correct } = attempt
    return {
      id,
      title,
      mode,
      quizId,
      startedAt,
      deadlineAt,
      finishedAt,
      finishReason,
      correct,
      total: attempt.questions.length,
      answered: attempt.questions.filter((q) => q.response).length,
    }
  }

  list(): AttemptSummary[] {
    return [...this.attempts.values()]
      .map((attempt) => this.summary(this.expired(attempt)))
      .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
      .slice(0, 100)
  }

  private graded(): Graded[] {
    const recent = [...this.attempts.values()].flatMap((found) => {
      const attempt = this.expired(found)
      return attempt.questions.flatMap((line) =>
        typeof line.correct === 'boolean'
          ? [
              {
                questionId: line.questionId,
                number: line.number,
                correct: line.correct,
                answered: Boolean(line.response),
                at: line.answeredAt ?? attempt.finishedAt ?? attempt.startedAt,
              },
            ]
          : [],
      )
    })
    return [...recent, ...this.copy.older]
  }

  /** Questões cuja resposta mais nova foi errada. */
  private missed(): Set<string> {
    const last = new Map<string, Graded>()
    for (const row of this.graded()) {
      const known = last.get(row.questionId)
      if (!known || row.at > known.at) last.set(row.questionId, row)
    }
    return new Set([...last.values()].filter((r) => !r.correct && r.answered).map((r) => r.questionId))
  }

  overview(filter: QuestionFilter): QuizOverview {
    const available = this.within(filter)
    const missed = this.missed()
    const history = this.list()
    return {
      available: available.length,
      missed: available.filter((q) => missed.has(q.id)).length,
      bank: this.questions.length,
      quizzes: this.quizzes
        .map(({ id, title, description, timeLimitMin, questionIds }) => ({
          id,
          title,
          description,
          timeLimitMin,
          questions: questionIds.filter((q) => this.live.has(q)).length,
        }))
        .filter((quiz) => quiz.questions > 0),
      open: history.filter((a) => !a.finishedAt),
      recent: history.filter((a) => a.finishedAt).slice(0, 5),
    }
  }

  stats(): QuizStats {
    const graded = this.graded()
    const questionOf = (row: Graded) =>
      this.versions.get(versionKey(row.questionId, row.number)) ?? this.live.get(row.questionId)
    const scores = (key: (row: Graded) => string) =>
      [...groupBy(graded, key)]
        .map(([name, rows]) => ({
          key: name,
          answered: rows.length,
          correct: rows.filter((r) => r.correct).length,
        }))
        .sort((a, b) => (a.key < b.key ? -1 : 1))
    const history = this.list()
    return {
      answered: graded.length,
      correct: graded.filter((r) => r.correct).length,
      regions: scores((r) => questionOf(r)?.regionId ?? NO_REGION),
      types: scores((r) => questionOf(r)?.type ?? '?'),
      evolution: history
        .filter((a) => a.finishedAt)
        .slice(0, 30)
        .reverse()
        .map(({ id, title, finishedAt, correct, total }) => ({
          id,
          title,
          finishedAt: finishedAt ?? '',
          correct: correct ?? 0,
          total,
        })),
      missed: this.missed().size,
      attempts: history,
    }
  }
}

function feedbackOf(question: BankQuestion, response?: QuizResponse): Feedback {
  const { type, body, sources } = question
  return {
    correct: response !== undefined && isRight(question, response),
    choices: body.choices.map((c) => ({
      key: c.key ?? '',
      correct: c.correct ?? false,
      explanation: c.explanation,
    })),
    order: type === 'ORDENACAO' ? body.choices.map((c) => c.key ?? '') : [],
    matches: Object.fromEntries(body.pairs.map((p) => [p.key, p.key])),
    statementTrue: body.statementTrue,
    accepted: body.accepted,
    explanation: body.explanation,
    sources,
  }
}
