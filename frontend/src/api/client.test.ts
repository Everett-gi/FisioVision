import { afterEach, expect, it, vi } from 'vitest'
import { api, unwrap } from './client'

// No navegador, endereço sem origem usa a da página. O Node não tem página, então a origem vem daqui.
vi.hoisted(() => {
  globalThis.Request = class extends Request {
    constructor(input: RequestInfo | URL, init?: RequestInit) {
      super(typeof input === 'string' ? new URL(input, 'http://local') : input, init)
    }
  }
})
afterEach(() => vi.unstubAllGlobals())

/** Servidor de mentira que, como o de verdade, lê o corpo de cada pedido. */
function server(answer: (path: string) => { status: number; body?: unknown }) {
  const seen: { path: string; body: string; csrf: string | null }[] = []
  vi.stubGlobal('document', { cookie: '__Host-XSRF-TOKEN=novo' })
  vi.stubGlobal('fetch', async (input: Request | string, init?: RequestInit) => {
    const request = typeof input === 'string' ? new Request(input, init) : input
    const path = new URL(request.url).pathname
    seen.push({ path, body: await request.text(), csrf: request.headers.get('X-XSRF-TOKEN') })
    const { status, body } = answer(path)
    return new Response(body === undefined ? null : JSON.stringify(body), { status })
  })
  return seen
}

const answerQuestion = () =>
  api.PUT('/api/v1/quiz/attempts/{id}/questions/{position}', {
    params: { path: { id: 'a', position: 3 } },
    body: { response: { matches: { x: 'y' } } },
  })

it('sessão vencida no meio da resposta: renova e reenvia o mesmo corpo', async () => {
  let expired = true
  const seen = server((path) => {
    if (path === '/api/v1/auth/refresh') {
      expired = false
      return { status: 204 }
    }
    return expired ? { status: 401, body: {} } : { status: 200, body: { position: 3 } }
  })

  expect(unwrap(await answerQuestion())).toEqual({ position: 3 })
  const sent = seen.filter((r) => r.path.includes('/questions/'))
  expect(sent).toHaveLength(2)
  expect(sent[1]).toEqual(sent[0])
  expect(JSON.parse(sent[1]?.body ?? '')).toEqual({ response: { matches: { x: 'y' } } })
  expect(sent[1]?.csrf).toBe('novo')
})

it('sessão que não renova devolve o 401, sem reenviar', async () => {
  const seen = server(() => ({ status: 401, body: {} }))
  expect((await answerQuestion()).response.status).toBe(401)
  expect(seen.map((r) => r.path)).toEqual(['/api/v1/quiz/attempts/a/questions/3', '/api/v1/auth/refresh'])
})

it('sessão que acabou não esconde o que se lê sem conta: pede de novo como visitante', async () => {
  let cookie = true
  const seen = server((path) => {
    if (path === '/api/v1/auth/refresh') {
      cookie = false
      return { status: 401, body: {} }
    }
    return cookie ? { status: 401, body: {} } : { status: 200, body: [] }
  })
  expect(unwrap(await api.GET('/api/v1/regions'))).toEqual([])
  expect(seen.map((r) => r.path)).toEqual(['/api/v1/regions', '/api/v1/auth/refresh', '/api/v1/regions'])
})

it('resposta trocada por outra é descartada, para não prender a conexão', async () => {
  const dropped: string[] = []
  const unread = (name: string, status: number) =>
    new Response(new ReadableStream({ cancel: () => void dropped.push(name) }), { status })
  let first = true
  vi.stubGlobal('document', { cookie: '__Host-XSRF-TOKEN=x' })
  vi.stubGlobal('fetch', async (input: Request | string) => {
    if (typeof input === 'string') return unread('refresh', 401)
    if (!first) return new Response('[]')
    first = false
    return unread('regions', 401)
  })
  expect(unwrap(await api.GET('/api/v1/regions'))).toEqual([])
  expect(dropped).toEqual(['refresh', 'regions'])
})

it('primeira visita: um pedido busca o cookie sozinho, e os outros esperam por ele', async () => {
  const page = { cookie: '' }
  const sent: string[] = []
  const answers: (() => void)[] = []
  vi.stubGlobal('document', page)
  vi.stubGlobal('fetch', (request: Request) => {
    sent.push(new URL(request.url).pathname)
    return new Promise<Response>((resolve) => answers.push(() => resolve(new Response('[]'))))
  })

  const all = Promise.all([
    api.GET('/api/v1/regions'),
    api.GET('/api/v1/sources'),
    api.GET('/api/v1/auth/options'),
  ])
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  await new Promise((resolve) => setTimeout(resolve, 20))
  expect(sent).toEqual(['/api/v1/regions'])

  // A resposta traz o cookie, e o resto sai junto, sem fila.
  page.cookie = '__Host-XSRF-TOKEN=unico'
  answers[0]?.()
  await vi.waitFor(() => expect(sent).toHaveLength(3))
  for (const answer of answers.slice(1)) answer()
  expect((await all).every(({ response }) => response.ok)).toBe(true)
})

it('primeira visita sem rede: a falha de um pedido não prende os outros', async () => {
  vi.stubGlobal('document', { cookie: '' })
  let calls = 0
  vi.stubGlobal('fetch', async () => {
    calls++
    throw new TypeError('sem rede')
  })
  const results = await Promise.allSettled([api.GET('/api/v1/regions'), api.GET('/api/v1/sources')])
  expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected'])
  expect(calls).toBe(2)
})

/** Página sem cookie: cada resposta fica presa até o teste soltar, e a primeira solta traz o cookie. */
function firstVisit() {
  const page = { cookie: '' }
  const sent: { path: string; csrf: string | null }[] = []
  const answers: (() => void)[] = []
  vi.stubGlobal('document', page)
  vi.stubGlobal('fetch', (request: Request) => {
    sent.push({ path: new URL(request.url).pathname, csrf: request.headers.get('X-XSRF-TOKEN') })
    return new Promise<Response>((resolve) =>
      answers.push(() => {
        page.cookie = '__Host-XSRF-TOKEN=unico'
        resolve(new Response('{}'))
      }),
    )
  })
  return { sent, answers }
}

const enter = () => api.POST('/api/v1/auth/login', { body: { email: 'a@b.test', password: 'x' } })

it('entrar antes de a primeira resposta chegar: espera, e leva o código que ela trouxe', async () => {
  const { sent, answers } = firstVisit()
  const all = Promise.all([api.GET('/api/v1/regions'), enter()])
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  answers[0]?.()
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  answers[1]?.()
  await all
  expect(sent[1]).toEqual({ path: '/api/v1/auth/login', csrf: 'unico' })
})

it('envio sem cookie nenhum: busca o código antes, em vez de ir sem ele e ser recusado', async () => {
  const { sent, answers } = firstVisit()
  const entering = enter()
  await vi.waitFor(() => expect(sent).toHaveLength(1))
  answers[0]?.()
  await vi.waitFor(() => expect(sent).toHaveLength(2))
  answers[1]?.()
  await entering
  expect(sent).toEqual([
    { path: '/api/v1/auth/options', csrf: null },
    { path: '/api/v1/auth/login', csrf: 'unico' },
  ])
})
