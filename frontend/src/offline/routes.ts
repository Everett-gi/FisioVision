import type { LibraryItem, Mark, QuizResponse } from '../api/client'
import { type Desk, type Local, PAGES } from './local'
import type { StudyFilter } from './study'
import {
  type Entry,
  type LateReview,
  type LateSettings,
  missing,
  type QuestionFilter,
  Refusal,
} from './types'

/*
 * A API do servidor, respondida pelo aparelho. Só existe aqui o que faz sentido sem internet; administração, conta e
 * vídeo não têm resposta local. Cada resposta tem a mesma forma da do servidor: as telas não sabem de onde ela veio.
 */
export type Pages = Record<string, unknown>

/** Telas que não mudam com o estudo: guardadas como o servidor respondeu. */
export const STATIC = [
  '/api/v1/regions',
  '/api/v1/sources',
  '/api/v1/anatomy/catalog',
  '/api/v1/auth/options',
  '/api/v1/auth/privacy-notice',
  '/api/v1/me',
  '/api/v1/content/fichas',
  '/api/v1/library',
  '/api/v1/videos',
] as const

export interface Ask {
  desk: Desk
  params: string[]
  query: URLSearchParams
  body: unknown
}

export interface Reply {
  body?: unknown
  bytes?: ArrayBuffer
  status?: number
  /** O que gravar na fila antes de responder. */
  entry?: Entry
}

export interface Route {
  method: string
  pattern: RegExp
  /** Depende do progresso da pessoa: com respostas por enviar, o servidor ainda não sabe de tudo. */
  personal: boolean
  run: (ask: Ask) => Promise<Reply>
}

const routes: Route[] = []

const compile = (path: string) => new RegExp(`^/api/v1${path.replace(/:\w+/g, '([^/]+)')}$`)

const route = (method: string, path: string, personal: boolean, run: Route['run']) =>
  routes.push({ method, pattern: compile(path), personal, run })

const needed = <T>(value: T | undefined): T => {
  if (value === undefined)
    throw new Refusal(
      503,
      'FALTA_BAIXAR',
      'Isto ainda não foi baixado neste aparelho. Conecte uma vez para baixar.',
    )
  return value
}

const local = async (desk: Desk): Promise<Local> => needed(await desk.local())
const pages = async (desk: Desk): Promise<Pages> => needed(await desk.vault.get<Pages>(PAGES))
const content = async (desk: Desk) => needed(await desk.content())

const get = (path: string, personal: boolean, answer: (local: Local, ask: Ask) => unknown) =>
  route('GET', path, personal, async (ask) => ({ body: await answer(await local(ask.desk), ask) }))

for (const url of STATIC)
  route('GET', url.replace('/api/v1', ''), false, async ({ desk }) => ({
    body: needed((await pages(desk))[url]),
  }))

route('GET', '/sources/:id', false, async ({ desk, params }) => {
  const sources = needed((await pages(desk))['/api/v1/sources']) as { id: string }[]
  const source = sources.find((s) => s.id === params[0])
  if (!source) throw missing('FONTE_NAO_ENCONTRADA', 'Esta fonte não existe no acervo.')
  return { body: source }
})

route('GET', '/content/fichas/:id', false, async ({ desk, params }) => {
  const ficha = (await content(desk)).fichas.find((f) => f.conceptId === params[0])
  if (!ficha) throw missing('FICHA_NAO_PUBLICADA', 'Ainda não há ficha publicada desta estrutura.')
  return { body: ficha }
})

route('GET', '/diagrams', false, async ({ desk }) => ({ body: (await content(desk)).diagrams }))
route('GET', '/diagrams/:id', false, async ({ desk, params }) => {
  const diagram = (await content(desk)).diagrams.find((d) => d.id === params[0])
  if (!diagram) throw missing('DIAGRAMA_NAO_ENCONTRADO', 'Este mapa ou linha do tempo não está no ar.')
  return { body: diagram }
})

// Cartões

const studyFilter = (query: URLSearchParams): StudyFilter => ({
  regiao: query.get('regiao') ?? undefined,
  sistema: query.get('sistema') ?? undefined,
  tema: query.get('tema') ?? undefined,
  tipo: (query.get('tipo') ?? undefined) as StudyFilter['tipo'],
})

get('/study/overview', true, ({ study }, { query }) => study.overview(studyFilter(query)))
get('/study/next', true, ({ study }, { query }) => study.next(studyFilter(query)))
get('/study/stats', true, ({ study }) => study.stats())
get('/study/settings', true, ({ study }) => study.settings)

route('POST', '/study/reviews', true, async ({ desk, body }) => {
  const { study } = await local(desk)
  const { review, repeated } = study.accept(body as LateReview & { ordinal: number })
  if (!repeated) await study.apply(review)
  return {
    body: study.outcome(review, repeated),
    entry: repeated ? undefined : { kind: 'cartao', value: review },
  }
})

route('PUT', '/study/settings', true, async ({ desk, body }) => {
  const { study } = await local(desk)
  const value = study.acceptSettings(body as LateSettings)
  study.applySettings(value)
  return { body: study.settings, entry: { kind: 'limites', value } }
})

// Questões

const quizFilter = (query: URLSearchParams): QuestionFilter => ({
  regionId: query.get('regiao') ?? undefined,
  topicId: query.get('tema') ?? undefined,
  type: (query.get('tipo') ?? undefined) as QuestionFilter['type'],
  difficulty: (query.get('dificuldade') ?? undefined) as QuestionFilter['difficulty'],
  sourceId: query.get('fonte') ?? undefined,
  conceptId: query.get('estrutura') ?? undefined,
})

get('/quiz/overview', true, ({ quiz }, { query }) => quiz.overview(quizFilter(query)))
get('/quiz/stats', true, ({ quiz }) => quiz.stats())
get('/quiz/attempts', true, ({ quiz }) => quiz.list())
get('/quiz/attempts/:id', true, ({ quiz }, { params }) => quiz.view(params[0] ?? ''))

route('POST', '/quiz/attempts', true, async ({ desk, body }) => {
  const { quiz } = await local(desk)
  const value = quiz.start(body as Parameters<typeof quiz.start>[0])
  quiz.apply(value)
  return { body: quiz.view(value.id), entry: { kind: 'tentativa', value } }
})

route('PUT', '/quiz/attempts/:id/questions/:position', true, async ({ desk, params, body }) => {
  const { quiz } = await local(desk)
  const [id = '', position] = params
  const { response } = body as { response: QuizResponse | null }
  const value = quiz.answer(id, Number(position), response ?? null)
  quiz.apply(value)
  return { body: quiz.question(id, Number(position)), entry: { kind: 'tentativa', value } }
})

route('POST', '/quiz/attempts/:id/finish', true, async ({ desk, params }) => {
  const { quiz } = await local(desk)
  const value = quiz.finish(params[0] ?? '')
  quiz.apply(value)
  return { body: quiz.view(value.id), entry: { kind: 'tentativa', value } }
})

// Casos e protocolos

get('/cases', true, ({ clinical }) => clinical.list())
get('/cases/runs/:id', true, ({ clinical }, { params }) => clinical.view(params[0] ?? ''))
get('/cases/:id', true, ({ clinical }, { params }) => clinical.intro(params[0] ?? ''))

route('POST', '/cases/:id/runs', true, async ({ desk, params, body }) => {
  const { clinical } = await local(desk)
  const value = clinical.start(params[0] ?? '', (body as { id: string }).id)
  clinical.applyRun(value)
  return { body: clinical.view(value.id), entry: { kind: 'percurso', value } }
})

route('PUT', '/cases/runs/:id/steps/:step', true, async ({ desk, params, body }) => {
  const { clinical } = await local(desk)
  const [id = '', step = ''] = params
  const value = clinical.answer(id, step, (body as { choices: string[] }).choices)
  clinical.applyRun(value)
  return { body: clinical.view(id), entry: { kind: 'percurso', value } }
})

get('/protocols', true, ({ clinical }) => clinical.protocolList())
get('/protocols/:id', true, ({ clinical }, { params }) => clinical.protocol(params[0] ?? ''))

route('PUT', '/protocols/:id/phases/:phase', true, async ({ desk, params, body }) => {
  const { clinical } = await local(desk)
  const [id = '', phase = ''] = params
  const value = clinical.mark(id, phase, (body as { studied: boolean }).studied)
  clinical.applyPhase(value)
  return { body: clinical.protocol(id), entry: { kind: 'fase', value } }
})

// Leitura

const inOrder = (a: Mark, b: Mark) =>
  a.sourceTitle.localeCompare(b.sourceTitle) || a.page - b.page || (a.startOffset ?? 0) - (b.startOffset ?? 0)

const plain = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .toLowerCase()

/** Nome do arquivo cifrado de um PDF no cofre. O leitor já confere, pelo SHA-256, se é o do ar. */
export const pdfName = (sourceId: string) => `pdf/${sourceId}`

get('/library/marks', true, ({ marks }, { query }) => {
  const wanted = plain(query.get('q') ?? '').trim()
  const color = query.get('cor')
  return [...marks.values()]
    .filter(
      (m) => (!color || m.color === color) && plain(`${m.quote ?? ''} ${m.note ?? ''}`).includes(wanted),
    )
    .sort(inOrder)
})

const libraryItem = async (desk: Desk, sourceId = ''): Promise<LibraryItem> => {
  const items = needed((await pages(desk))['/api/v1/library']) as LibraryItem[]
  const item = items.find((i) => i.sourceId === sourceId)
  if (!item) throw missing('PDF_NAO_DISPONIVEL', 'Este PDF não está disponível para leitura.')
  return item
}

route('GET', '/library/:id', false, async ({ desk, params }) => ({
  body: await libraryItem(desk, params[0]),
}))

route('GET', '/library/:id/file', false, async ({ desk, params }) => {
  const bytes = await desk.vault.getBytes(pdfName(params[0] ?? ''))
  if (!bytes)
    throw new Refusal(503, 'PDF_NAO_BAIXADO', 'Sem internet, só abre o PDF que você já abriu neste aparelho.')
  return { bytes }
})

route('GET', '/library/:id/search', false, async () => {
  throw new Refusal(503, 'SEM_INTERNET', 'A busca no texto do PDF precisa de internet.')
})

get('/library/:id/marks', true, ({ marks }, { params }) =>
  [...marks.values()].filter((m) => m.sourceId === params[0]).sort(inOrder),
)

route('PUT', '/library/:id/marks/:mark', true, async ({ desk, params, body }) => {
  const [sourceId = '', id = ''] = params
  const { title, fileSha256 } = await libraryItem(desk, sourceId)
  const at = new Date().toISOString()
  const { page, kind, color, quote, prefix, suffix, startOffset, endOffset, note } = body as Mark
  const mark = { page, kind, color, quote, prefix, suffix, startOffset, endOffset, note }
  const known = (await local(desk)).marks.get(id)
  return {
    body: { ...known, ...mark, id, sourceId, sourceTitle: title, fileSha256, updatedAt: at },
    entry: { kind: 'marca', value: { id, sourceId, mark, at } },
  }
})

route('DELETE', '/library/:id/marks/:mark', true, async ({ desk, params }) => {
  const [sourceId = '', id = ''] = params
  if (!(await local(desk)).marks.has(id))
    throw missing('MARCACAO_NAO_ENCONTRADA', 'Esta marcação não existe.')
  return { status: 204, entry: { kind: 'marca', value: { id, sourceId, at: new Date().toISOString() } } }
})

export function findRoute(method: string, path: string): { route: Route; params: string[] } | undefined {
  for (const known of routes) {
    if (known.method !== method) continue
    const found = known.pattern.exec(path)
    if (found) return { route: known, params: found.slice(1).map(decodeURIComponent) }
  }
  return undefined
}
