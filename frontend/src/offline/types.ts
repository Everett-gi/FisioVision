import type { components } from '../api/schema'

type Schemas = components['schemas']

/** O que o servidor entrega para levar. */
export type ContentPack = Schemas['ContentPack']
export type ProgressCopy = Schemas['ProgressCopy']
export type StudySnapshot = Schemas['StudySnapshot']
export type AssessmentSnapshot = Schemas['AssessmentSnapshot']
export type ClinicalSnapshot = Schemas['ClinicalSnapshot']
export type BankQuestion = Schemas['BankQuestion']
export type QuizPlan = Schemas['QuizPlan']
export type AttemptCopy = Schemas['AttemptCopy']
export type AttemptLine = Schemas['AttemptLine']
export type QuestionFilter = Schemas['QuestionFilter']
export type RunCopy = Schemas['RunCopy']
export type PackedClinical = Schemas['PackedClinical']
export type PublishedClinical = Schemas['PublishedClinical']
export type CardState = Schemas['CardState']
export type ReviewLine = Schemas['ReviewLine']
export type LateReview = Schemas['LateReviewRequest']
export type LateAttempt = Schemas['LateAttemptRequest']
export type LateRun = Schemas['LateRunRequest']
export type LatePhase = Schemas['LatePhaseRequest']
export type LateMark = Schemas['LateMarkRequest']
export type LateSettings = Schemas['LateSettingsRequest']
export type SyncRequest = Schemas['SyncRequest']
export type SyncAnswer = Schemas['SyncAnswer']

/** O que a pessoa fez e ainda não está na cópia do progresso. */
export type Entry =
  | { kind: 'cartao'; value: LateReview }
  | { kind: 'tentativa'; value: AttemptCopy }
  | { kind: 'percurso'; value: RunCopy }
  | { kind: 'fase'; value: LatePhase }
  | { kind: 'marca'; value: LateMark & { at: string } }
  | { kind: 'limites'; value: LateSettings }

/**
 * Uma linha da fila. `sent`: o servidor já tem isto; a linha só espera a próxima cópia do progresso, que virá com ela.
 * `stamp` muda a cada gravação: serve para não apagar uma linha que mudou enquanto era enviada.
 */
export type Queued = Entry & { sent: boolean; stamp: string; at: number }

/** Recusa com o mesmo código e a mesma frase do servidor. */
export class Refusal extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export const missing = (code: string, message: string) => new Refusal(404, code, message)
export const conflict = (code: string, message: string) => new Refusal(409, code, message)
export const broken = (code: string, message: string) => new Refusal(422, code, message)

/** Hora no formato do servidor, sempre com três casas. */
export const stampOf = (at: number) => new Date(at).toISOString()

export const countBy = <T>(list: readonly T[], key: (item: T) => string | null | undefined) => {
  const counts = new Map<string, number>()
  for (const item of list) {
    const name = key(item)
    if (name !== null && name !== undefined) counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return counts
}

export const groupBy = <T>(list: readonly T[], key: (item: T) => string) => {
  const groups = new Map<string, T[]>()
  for (const item of list) {
    const name = key(item)
    const group = groups.get(name)
    if (group) group.push(item)
    else groups.set(name, [item])
  }
  return groups
}
