import type { Rating } from '../api/client'

/*
 * FSRS-6 no aparelho: a mesma conta de `backend/.../study/fsrs/Fsrs.kt`, para o cartão voltar no dia certo também sem
 * internet. `fsrs.test.ts` compara com os mesmos números de referência do servidor. Quando a conexão volta, o servidor
 * refaz a conta com a hora de cada resposta, e o resultado dele é o que vale.
 */
export type Phase = 'APRENDENDO' | 'REVISAO' | 'REAPRENDENDO'

export interface FsrsConfig {
  parameters: number[]
  desiredRetention: number
  learningStepsSeconds: number[]
  relearningStepsSeconds: number[]
  maximumInterval: number
  fuzz: boolean
}

/** Horas em milissegundos; estabilidade em dias. */
export interface Memory {
  phase: Phase
  step: number | null
  stability: number | null
  difficulty: number | null
  due: number | null
  last: number | null
}

export const NEW: Memory = {
  phase: 'APRENDENDO',
  step: 0,
  stability: null,
  difficulty: null,
  due: null,
  last: null,
}

export const RATING_VALUE: Record<Rating, number> = { ERREI: 1, DIFICIL: 2, BOM: 3, FACIL: 4 }

const DAY = 86_400_000
const STABILITY_MIN = 0.001
const FUZZ_RANGES = [
  [2.5, 7, 0.15],
  [7, 20, 0.1],
  [20, Number.POSITIVE_INFINITY, 0.05],
] as const

const between = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high)

/** Arredonda o meio para o par, como o servidor e a referência. */
export function rint(value: number): number {
  const floor = Math.floor(value)
  const rest = value - floor
  if (rest !== 0.5) return Math.round(value)
  return floor % 2 === 0 ? floor : floor + 1
}

export class Fsrs {
  private readonly w: number[]
  private readonly decay: number
  private readonly factor: number

  constructor(readonly config: FsrsConfig) {
    this.w = config.parameters
    this.decay = -this.p(20)
    this.factor = 0.9 ** (1 / this.decay) - 1
  }

  private p(index: number): number {
    return this.w[index] ?? 0
  }

  review(memory: Memory, rating: Rating, at: number, draw: number): Memory {
    const { learningStepsSeconds, relearningStepsSeconds } = this.config
    const sameDay = memory.last !== null && Math.trunc((at - memory.last) / DAY) < 1
    const value = RATING_VALUE[rating]
    let { phase, step } = memory
    let stability: number
    let difficulty: number
    let interval: number

    if (memory.stability === null || memory.difficulty === null) {
      stability = Math.max(this.p(value - 1), STABILITY_MIN)
      difficulty = between(this.initialDifficulty(value), 1, 10)
    } else {
      stability = sameDay
        ? this.shortTerm(memory.stability, value)
        : this.nextStability(memory.difficulty, memory.stability, this.retrievability(memory, at), value)
      difficulty = this.nextDifficulty(memory.difficulty, value)
    }

    if (memory.phase === 'REVISAO') {
      const [relearn] = relearningStepsSeconds
      if (value === 1 && relearn !== undefined) {
        phase = 'REAPRENDENDO'
        step = 0
        interval = relearn * 1000
      } else {
        interval = this.nextInterval(stability) * DAY
      }
    } else {
      const list = memory.phase === 'APRENDENDO' ? learningStepsSeconds : relearningStepsSeconds
      const next = this.steps(list, memory.step ?? 0, value)
      step = next?.step ?? null
      if (!next) phase = 'REVISAO'
      interval = next ? next.seconds * 1000 : this.nextInterval(stability) * DAY
    }

    const final = this.config.fuzz && phase === 'REVISAO' ? this.fuzzed(interval / DAY, draw) * DAY : interval
    return { phase, step, stability, difficulty, due: at + final, last: at }
  }

  retrievability({ last, stability }: Memory, at: number): number {
    if (last === null || stability === null) return 0
    const elapsed = Math.max(0, Math.floor((at - last) / DAY))
    return (1 + (this.factor * elapsed) / stability) ** this.decay
  }

  private steps(list: number[], step: number, rating: number): { seconds: number; step: number } | null {
    const [first, second] = list
    if (first === undefined || (step >= list.length && rating !== 1)) return null
    if (rating === 1) return { seconds: first, step: 0 }
    if (rating === 2) {
      if (step > 0) return { seconds: list[step] ?? first, step }
      return { seconds: second === undefined ? (first * 3) / 2 : (first + second) / 2, step }
    }
    const next = list[step + 1]
    return rating === 3 && next !== undefined ? { seconds: next, step: step + 1 } : null
  }

  private nextInterval(stability: number): number {
    const raw = (stability / this.factor) * (this.config.desiredRetention ** (1 / this.decay) - 1)
    return Math.min(Math.max(rint(raw), 1), this.config.maximumInterval)
  }

  private fuzzed(days: number, draw: number): number {
    if (days < 2.5) return days
    let delta = 1
    for (const [start, end, f] of FUZZ_RANGES) delta += f * Math.max(Math.min(days, end) - start, 0)
    const high = Math.min(rint(days + delta), this.config.maximumInterval)
    const low = Math.min(Math.max(2, rint(days - delta)), high)
    return Math.min(Math.floor(draw * (high - low + 1) + low), this.config.maximumInterval)
  }

  private initialDifficulty(rating: number): number {
    return this.p(4) - Math.E ** (this.p(5) * (rating - 1)) + 1
  }

  private shortTerm(s: number, rating: number): number {
    let increase = Math.E ** (this.p(17) * (rating - 3 + this.p(18))) * s ** -this.p(19)
    if (rating !== 1) increase = Math.max(increase, 1)
    return Math.max(s * increase, STABILITY_MIN)
  }

  private nextDifficulty(d: number, rating: number): number {
    const delta = -(this.p(6) * (rating - 3))
    const damped = d + ((10 - d) * delta) / 9
    return between(this.p(7) * this.initialDifficulty(4) + (1 - this.p(7)) * damped, 1, 10)
  }

  private nextStability(d: number, s: number, r: number, rating: number): number {
    if (rating === 1) {
      const long =
        this.p(11) * d ** -this.p(12) * ((s + 1) ** this.p(13) - 1) * Math.E ** ((1 - r) * this.p(14))
      return Math.max(Math.min(long, s / Math.E ** (this.p(17) * this.p(18))), STABILITY_MIN)
    }
    const hard = rating === 2 ? this.p(15) : 1
    const easy = rating === 4 ? this.p(16) : 1
    const growth =
      Math.E ** this.p(8) * (11 - d) * s ** -this.p(9) * (Math.E ** ((1 - r) * this.p(10)) - 1) * hard * easy
    return Math.max(s * (1 + growth), STABILITY_MIN)
  }
}
