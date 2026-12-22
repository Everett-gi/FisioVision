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
