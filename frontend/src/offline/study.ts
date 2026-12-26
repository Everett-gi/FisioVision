import type { NextCard, Rating, StudyCard, StudyOverview, StudySearch, StudyStats } from '../api/client'
import { FIELDS } from '../study/words'
import { addDays, dayOf, daysBetween, startOf } from './days'
import { Fsrs, type Memory, NEW, type Phase, RATING_VALUE } from './fsrs'
import { draw, order } from './spread'
import {
  broken,
  type CardState,
  conflict,
  countBy,
  groupBy,
  type LateReview,
  type LateSettings,
  missing,
  type ReviewLine,
  type StudySnapshot,
  stampOf,
} from './types'

/*
 * A fila de cartões sem internet: as regras de `StudyService.kt` e `StudyInsights.kt`, sobre a cópia do progresso.
 */
const RATINGS: Rating[] = ['ERREI', 'DIFICIL', 'BOM', 'FACIL']
const FREE_NEW_PER_DAY = 20
const LEARN_AHEAD = 20 * 60_000
const HISTORY_DAYS = 90
const RECALL_DAYS = 30
const MAX_DURATION = 600_000

interface Item {
  card: StudyCard
  state?: CardState
}

export type StudyFilter = Pick<StudySearch, 'regiao' | 'sistema' | 'tema' | 'tipo'>

const memoryOf = (state?: CardState): Memory =>
  state
    ? {
        phase: state.phase as Phase,
        step: state.step ?? null,
        stability: state.stability,
        difficulty: state.difficulty,
        due: Date.parse(state.dueAt),
        last: Date.parse(state.lastReviewAt),
      }
    : NEW

const matches = (filter: StudyFilter) => (card: StudyCard) =>
  (!filter.regiao || card.regionId === filter.regiao) &&
  (!filter.tema || card.topicIds.includes(filter.tema)) &&
  (!filter.tipo || card.field === filter.tipo) &&
  (!filter.sistema || card.systemId === filter.sistema)

const byDue = (a: Item, b: Item) =>
  (a.state?.dueAt ?? '') < (b.state?.dueAt ?? '') ? -1 : a.state?.dueAt === b.state?.dueAt ? 0 : 1

export class Study {
  private readonly fsrs: Fsrs
  private readonly states: Map<string, CardState>
  private readonly reviews: ReviewLine[]
  private readonly byId: Map<string, StudyCard>
  private orders: Promise<Map<string, bigint>> | undefined
  settings: StudySnapshot['settings']

  constructor(
    private readonly userId: string,
    private readonly cards: StudyCard[],
    private readonly copy: StudySnapshot,
    private readonly now: () => number,
  ) {
    this.fsrs = new Fsrs(copy.scheduler)
    this.states = new Map(copy.cards.map((state) => [state.cardId, state]))
    this.reviews = [...copy.reviews]
    this.byId = new Map(cards.map((card) => [card.id, card]))
    this.settings = copy.settings
  }

  /** O estado do cartão, se for do texto que está no ar. Texto trocado faz o cartão voltar a ser novo. */
  private stateOf(card: StudyCard): CardState | undefined {
    const state = this.states.get(card.id)
    return state?.contentRevision === card.contentRevision ? state : undefined
  }

  /** Põe uma resposta da fila por cima da cópia, na hora em que foi dada. */
  async apply(review: LateReview): Promise<void> {
    const card = this.byId.get(review.cardId)
    if (!card || card.contentRevision !== review.contentRevision) return
    if (this.reviews.some((known) => known.id === review.id)) return
    const at = Date.parse(review.at)
    const state = this.stateOf(card)
    if (state && at <= Date.parse(state.lastReviewAt)) return
    const ordinal = (state?.reviews ?? 0) + 1
    const lot = await draw(this.userId, card.id, card.contentRevision, ordinal)
    const after = this.fsrs.review(memoryOf(state), review.rating, at, lot)
    this.states.set(card.id, {
      cardId: card.id,
      contentRevision: card.contentRevision,
      reviews: ordinal,
      phase: after.phase,
      step: after.step ?? undefined,
      stability: after.stability ?? 0,
      difficulty: after.difficulty ?? 0,
      dueAt: stampOf(after.due ?? at),
      lastReviewAt: stampOf(at),
    })
    this.reviews.push({
      id: review.id,
      cardId: card.id,
      sessionId: review.sessionId,
      rating: RATING_VALUE[review.rating],
      reviewedAt: stampOf(at),
      studyDay: dayOf(at, this.copy.timezone),
      durationMs: Math.min(review.durationMs ?? 0, MAX_DURATION),
      phaseBefore: state?.phase ?? 'NOVO',
    })
  }

  applySettings(limits: LateSettings) {
    this.settings = { ...limits, newPerDay: this.capped(limits.newPerDay) }
  }

  private capped = (count: number) => (this.copy.paid ? count : Math.min(count, FREE_NEW_PER_DAY))

  private async ordered(items: Item[]): Promise<Item[]> {
    this.orders ??= Promise.all(
      this.cards.map(async (card) => [card.id, await order(this.userId, card.id)] as const),
    ).then((pairs) => new Map(pairs))
    const orders = await this.orders
    const place = (item: Item) => orders.get(item.card.id) ?? 0n
    return [...items].sort((a, b) => (place(a) < place(b) ? -1 : place(a) > place(b) ? 1 : 0))
  }

  private async queue(filter: StudyFilter) {
    const now = this.now()
    const zone = this.copy.timezone
    const today = dayOf(now, zone)
    const dayEnd = startOf(addDays(today, 1), zone)
    const mine = this.reviews.filter((r) => r.studyDay === today)
    const newToday = new Set(mine.filter((r) => r.phaseBefore === 'NOVO').map((r) => r.cardId)).size
    const reviewsToday = mine.filter((r) => r.phaseBefore === 'REVISAO').length
    const items: Item[] = this.cards
      .filter(matches(filter))
      .map((card) => ({ card, state: this.stateOf(card) }))
    const due = (item: Item) => Date.parse(item.state?.dueAt ?? '')
    const started = items.filter((item) => item.state)
    const learning = started.filter((item) => item.state?.phase !== 'REVISAO').sort(byDue)
    const fresh = await this.ordered(items.filter((item) => !item.state))
    return {
      now,
      today,
      learningDue: learning.filter((item) => due(item) <= now),
      learningAhead: learning.filter((item) => due(item) > now && due(item) <= now + LEARN_AHEAD),
      learningLater: learning.filter((item) => due(item) > now && due(item) <= dayEnd),
      reviewDue: started
        .filter((item) => item.state?.phase === 'REVISAO' && due(item) < dayEnd)
        .sort(byDue)
        .slice(0, Math.max(0, this.settings.reviewsPerDay - reviewsToday)),
      newCards: fresh.slice(0, Math.max(0, this.settings.newPerDay - newToday)),
      total: items.length,
      seen: started.length,
      newToday,
      reviewsToday,
      answeredToday: mine.length,
    }
  }

  async next(filter: StudyFilter): Promise<NextCard> {
    const queue = await this.queue(filter)
    const counts = {
      learning: queue.learningDue.length,
      review: queue.reviewDue.length,
      new: queue.newCards.length,
    }
    const pick = queue.learningDue[0] ?? queue.reviewDue[0] ?? queue.newCards[0] ?? queue.learningAhead[0]
    if (!pick) return { answers: [], counts, nextAt: queue.learningLater[0]?.state?.dueAt }
    const { card, state } = pick
    const ordinal = (state?.reviews ?? 0) + 1
    const lot = await draw(this.userId, card.id, card.contentRevision, ordinal)
    const answers = RATINGS.map((rating) => {
      const after = this.fsrs.review(memoryOf(state), rating, queue.now, lot)
      return { rating, seconds: Math.floor(((after.due ?? queue.now) - queue.now) / 1000) }
    })
    return { card, due: this.dueInfo(state, queue.today), ordinal, answers, counts }
  }

  private dueInfo(state: CardState | undefined, today: string): NonNullable<NextCard['due']> {
    if (!state) return { kind: 'NOVO', overdueDays: 0 }
    const kind = state.phase as Phase
    const { learningStepsSeconds, relearningStepsSeconds } = this.copy.scheduler
    return {
      kind,
      dueAt: state.dueAt,
      overdueDays:
        kind === 'REVISAO'
          ? Math.max(0, daysBetween(dayOf(Date.parse(state.dueAt), this.copy.timezone), today))
          : 0,
      step: typeof state.step === 'number' ? state.step + 1 : undefined,
      steps:
        kind === 'APRENDENDO'
          ? learningStepsSeconds.length
          : kind === 'REAPRENDENDO'
            ? relearningStepsSeconds.length
            : undefined,
    }
  }

  /** Confere a resposta e devolve a linha da fila. Quem grava é quem chamou. */
  accept(body: Omit<LateReview, 'at' | 'contentRevision'> & { ordinal: number }): {
    review: LateReview
    repeated: boolean
  } {
    const card = this.byId.get(body.cardId)
    if (!card) throw missing('CARTAO_FORA_DO_AR', 'Este cartão saiu do ar. Siga para o próximo.')
    const known = this.reviews.find((r) => r.id === body.id)
    if (!known && body.ordinal !== (this.stateOf(card)?.reviews ?? 0) + 1) {
      throw conflict(
        'CARTAO_JA_RESPONDIDO',
        'Este cartão já foi respondido em outra aba ou aparelho. Siga para o próximo.',
      )
    }
    const { id, cardId, sessionId, rating, durationMs } = body
    const at = known ? known.reviewedAt : stampOf(this.now())
    return {
      review: { id, cardId, sessionId, rating, durationMs, at, contentRevision: card.contentRevision },
      repeated: Boolean(known),
    }
  }

  outcome(review: LateReview, repeated: boolean) {
    const state = this.states.get(review.cardId)
    const dueAt = state?.dueAt ?? review.at
    return {
      id: review.id,
      cardId: review.cardId,
      rating: review.rating,
      phase: state?.phase ?? 'APRENDENDO',
      dueAt,
      intervalSeconds: Math.floor((Date.parse(dueAt) - Date.parse(review.at)) / 1000),
      repeated,
    }
  }

  acceptSettings(limits: LateSettings): LateSettings {
    if (limits.newPerDay > FREE_NEW_PER_DAY && !this.copy.paid) {
      throw broken('LIMITE_DO_PLANO', `No plano grátis, são até ${FREE_NEW_PER_DAY} cartões novos por dia.`)
    }
    return limits
  }

  async overview(filter: StudyFilter): Promise<StudyOverview> {
    const queue = await this.queue(filter)
    const zone = this.copy.timezone
    const forecast = countBy(
      this.cards.filter(matches(filter)).flatMap((card) => {
        const state = this.stateOf(card)
        return state?.phase === 'REVISAO' ? [dayOf(Date.parse(state.dueAt), zone)] : []
      }),
      (day) => (day < queue.today ? queue.today : day),
    )
    const fields = countBy(this.cards.filter(matches({ ...filter, tipo: undefined })), (card) => card.field)
    const options = (key: (card: StudyCard) => string | null | undefined) =>
      [...countBy(this.cards, key)].map(([id, cards]) => ({ id, cards }))
    return {
      counts: {
        learning: queue.learningDue.length,
        review: queue.reviewDue.length,
        new: queue.newCards.length,
      },
      total: queue.total,
      seen: queue.seen,
      answeredToday: queue.answeredToday,
      newToday: queue.newToday,
      reviewsToday: queue.reviewsToday,
      nextAt: queue.learningLater[0]?.state?.dueAt,
      forecast: Array.from({ length: 7 }, (_, i) => {
        const day = addDays(queue.today, i)
        return { day, cards: forecast.get(day) ?? 0 }
      }),
      options: {
        regions: options((card) => card.regionId),
        systems: options((card) => card.systemId),
        topics: [
          ...countBy(
            this.cards.flatMap((card) => card.topicIds),
            (id) => id,
          ),
        ].map(([id, cards]) => ({ id, cards })),
        // Na ordem em que o servidor lista os tipos.
        fields: FIELDS.flatMap((field) => {
          const cards = fields.get(field)
          return cards ? [{ field, cards }] : []
        }),
      },
      settings: this.settings,
    }
  }

  stats(): StudyStats {
    const now = this.now()
    const zone = this.copy.timezone
    const today = dayOf(now, zone)
    const since = addDays(today, 1 - HISTORY_DAYS)
    const recent = addDays(today, 1 - RECALL_DAYS)
    const reviews = this.reviews
      .filter((r) => r.studyDay >= since)
      .sort((a, b) => (a.reviewedAt < b.reviewedAt ? -1 : 1))
    const time = (list: ReviewLine[]) => list.reduce((sum, r) => sum + (r.durationMs ?? 0), 0)
    const rated = (list: ReviewLine[], rating: number) => list.filter((r) => r.rating === rating).length
    const live = this.cards.flatMap((card) => this.stateOf(card) ?? [])
    const dayStart = startOf(today, zone)
    const dayEnd = startOf(addDays(today, 1), zone)
    const due = (state: CardState) => Date.parse(state.dueAt)
    const known = reviews.filter((r) => this.byId.has(r.cardId))
    const cardOf = (r: ReviewLine) => this.byId.get(r.cardId) as StudyCard
    return {
      days: [...groupBy(reviews, (r) => r.studyDay)]
        .map(([day, list]) => ({
          day,
          answers: list.length,
          newCards: list.filter((r) => r.phaseBefore === 'NOVO').length,
          studyMs: time(list),
        }))
        .sort((a, b) => (a.day < b.day ? -1 : 1)),
      dueNow: live.filter((s) => (s.phase === 'REVISAO' ? due(s) < dayEnd : due(s) <= now)).length,
      overdue: live.filter((s) => s.phase === 'REVISAO' && due(s) < dayStart).length,
      regions: [
        ...groupBy(
          known.filter((r) => r.phaseBefore === 'REVISAO' && r.studyDay >= recent && cardOf(r).regionId),
          (r) => cardOf(r).regionId ?? '',
        ),
      ]
        .map(([regionId, list]) => ({
          regionId,
          reviews: list.length,
          recalled: list.filter((r) => r.rating > 1).length,
        }))
        .sort((a, b) => (a.regionId < b.regionId ? -1 : 1)),
      hardest: [...groupBy(known, (r) => cardOf(r).conceptId)]
        .flatMap(([conceptId, list]) => {
          const first = list[0]
          const forgotten = rated(list, 1)
          if (!first || list.length < 4 || forgotten === 0) return []
          return [{ conceptId, structure: cardOf(first).structure, answers: list.length, forgotten }]
        })
        .sort((a, b) => b.forgotten / b.answers - a.forgotten / a.answers || b.forgotten - a.forgotten)
        .slice(0, 5),
      sessions: [...groupBy(reviews, (r) => r.sessionId)]
        .map(([id, list]) => ({
          id,
          startedAt: list[0]?.reviewedAt ?? '',
          endedAt: list.at(-1)?.reviewedAt ?? '',
          answers: list.length,
          again: rated(list, 1),
          hard: rated(list, 2),
          good: rated(list, 3),
          easy: rated(list, 4),
          studyMs: time(list),
        }))
        .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
        .slice(0, 10),
    }
  }
}
