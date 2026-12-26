import { describe, expect, it } from 'vitest'
import { tripOf } from './engine'
import { Quiz } from './quiz'
import { findRoute } from './routes'
import type { AttemptCopy, BankQuestion, Entry, Queued } from './types'

const line = (entry: Entry, at = 1): Queued => ({ ...entry, sent: false, stamp: `s${at}`, at })
const review = (id: string): Entry => ({
  kind: 'cartao',
  value: {
    id,
    cardId: 'c',
    sessionId: 'sessao-1',
    contentRevision: 1,
    rating: 'BOM',
    at: '2026-12-26T10:00:00.000Z',
  },
})

const question: BankQuestion = {
  id: 'q1',
  number: 2,
  type: 'ESCOLHA_UNICA',
  topicIds: [],
  sources: [],
  regionId: 'tronco',
  body: {
    stem: 'DEMO?',
    pairs: [],
    accepted: [],
    choices: [
      { key: 'a', text: 'certa', correct: true, explanation: 'porque sim' },
      { key: 'b', text: 'errada', correct: false },
    ],
  },
}

const quizAt = (now: () => number, attempts: AttemptCopy[] = []) =>
  new Quiz([question], [], { attempts, older: [], seen: [], versions: [] }, now)

describe('a viagem até o servidor', () => {
  it('leva os mais antigos primeiro, em partes, e não esquece o resto', () => {
    const queue = new Map(
      Array.from({ length: 450 }, (_, i) => [`fila/cartao/${i}`, line(review(`r${i}`), i)]),
    )
    const first = tripOf(queue)
    expect(first.request.reviews).toHaveLength(200)
    expect(first.request.reviews?.[0]?.id).toBe('r0')
    for (const name of first.lines.keys()) queue.delete(name)
    for (const name of tripOf(queue).lines.keys()) queue.delete(name)
    expect(queue.size).toBe(50)
  })

  it('manda as escolhas, e nunca a nota nem o que é certo', () => {
    const quiz = quizAt(() => Date.parse('2026-12-26T10:00:00Z'))
    let attempt = quiz.start({ id: 'tentativa-1', mode: 'PROVA', count: 1, timeLimitMin: 30 })
    quiz.apply(attempt)
    attempt = quiz.answer('tentativa-1', 1, { choices: ['a'] })
    quiz.apply(attempt)
    attempt = quiz.finish('tentativa-1')
    expect(attempt.correct).toBe(1)
    const { request } = tripOf(new Map([['fila/tentativa/1', line({ kind: 'tentativa', value: attempt })]]))
    expect(request.attempts?.[0]).toMatchObject({ id: 'tentativa-1', timeLimitMin: 30 })
    expect(JSON.stringify(request)).not.toMatch(/"correct"|certa|porque sim/)
  })
})

describe('questões no aparelho', () => {
  it('na prova, a correção só aparece no fim', () => {
    const quiz = quizAt(() => Date.parse('2026-12-26T10:00:00Z'))
    quiz.apply(quiz.start({ id: 'tentativa-1', mode: 'PROVA', count: 1 }))
    quiz.apply(quiz.answer('tentativa-1', 1, { choices: ['b'] }))
    expect(quiz.view('tentativa-1').questions[0]?.feedback).toBeUndefined()
    expect(quiz.view('tentativa-1').correct).toBeUndefined()
    quiz.apply(quiz.finish('tentativa-1'))
    expect(quiz.view('tentativa-1').questions[0]?.feedback?.correct).toBe(false)
    expect(() => quiz.answer('tentativa-1', 1, { choices: ['a'] })).toThrow('já foi finalizada')
  })

  it('no estudo, a resposta conferida não troca; na prova com tempo, o prazo fecha sozinho', () => {
    let now = Date.parse('2026-12-26T10:00:00Z')
    const quiz = quizAt(() => now)
    quiz.apply(quiz.start({ id: 'estudo-01', mode: 'ESTUDO', count: 1 }))
    quiz.apply(quiz.answer('estudo-01', 1, { choices: ['b'] }))
    expect(() => quiz.answer('estudo-01', 1, { choices: ['a'] })).toThrow('fica gravada')
    expect(quiz.overview({}).missed).toBe(1)

    quiz.apply(quiz.start({ id: 'prova-001', mode: 'PROVA', count: 1, timeLimitMin: 1 }))
    now += 70_000
    expect(quiz.view('prova-001')).toMatchObject({ finishReason: 'TEMPO', correct: 0 })
    expect(() => quiz.answer('prova-001', 1, { choices: ['a'] })).toThrow('O tempo desta prova acabou')
  })
})

it('o que não tem sentido sem internet não tem resposta no aparelho', () => {
  for (const [method, path] of [
    ['POST', '/api/v1/auth/login'],
    ['POST', '/api/v1/me/export'],
    ['PUT', '/api/v1/me/profile'],
    ['GET', '/api/v1/admin/users'],
    ['POST', '/api/v1/offline/sync'],
    ['GET', '/api/v1/me/sessions'],
  ] as const)
    expect(findRoute(method, path), path).toBeUndefined()
  expect(findRoute('GET', '/api/v1/cases/runs/abc')?.params).toEqual(['abc'])
  expect(findRoute('GET', '/api/v1/library/marks')?.params).toEqual([])
})
