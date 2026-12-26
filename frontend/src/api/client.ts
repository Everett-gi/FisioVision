import { type QueryClient, queryOptions } from '@tanstack/react-query'
import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

type Schemas = components['schemas']
export type Region = Schemas['TaxonomyNodeView']
export type Source = Schemas['SourceView']
export type Catalog = Schemas['AnatomyCatalogView']
export type Concept = Schemas['AnatomyConceptView']
export type Model = Schemas['AnatomyModelView']
export type Landmark = Schemas['LandmarkView']
export type Attachment = Schemas['AttachmentView']
export type CitedName = Schemas['CitedName']
export type Me = Schemas['MeView']
export type Notice = Schemas['NoticeView']
export type SessionInfo = Schemas['SessionView']
export type UserRow = Schemas['UserRow']
export type AuditEvent = Schemas['AuditEventView']
export type UserPage = Schemas['UserPage']
export type ItemSummary = Schemas['ItemSummary']
export type ItemView = Schemas['ItemView']
export type VersionView = Schemas['VersionView']
export type Reference = Schemas['Reference']
export type PublishedFicha = Schemas['PublishedView']
export type PublishedEntry = Schemas['PublishedEntry']
export type VersionState = Schemas['VersionView']['state']
export type AuditPage = Schemas['AuditPage']
export type StudyCard = Schemas['StudyCard']
export type NextCard = Schemas['NextCard']
export type DueInfo = Schemas['DueInfo']
export type CardField = Schemas['StudyCard']['field']
export type Rating = Schemas['AnswerPreview']['rating']
export type StudyOverview = Schemas['StudyOverview']
export type StudyStats = Schemas['StudyStats']
export type CardView = Schemas['CardView']
export type CardSource = Schemas['CardSource']
export type QuestionType = Schemas['QuestionSummary']['type']
export type Difficulty = NonNullable<Schemas['QuestionVersionView']['difficulty']>
export type QuestionSummary = Schemas['QuestionSummary']
export type QuestionAdminView = Schemas['QuestionAdminView']
export type QuestionVersion = Schemas['QuestionVersionView']
export type QuestionBody = Schemas['QuestionBody']
export type QuestionRef = Schemas['QuestionRef']
export type QuizAdminView = Schemas['QuizAdminView']
export type QuizOverview = Schemas['AssessmentOverview']
export type QuizStats = Schemas['AssessmentStats']
export type Attempt = Schemas['AttemptView']
export type AttemptSummary = Schemas['AttemptSummary']
export type AttemptMode = Schemas['AttemptView']['mode']
export type StudentQuestion = Schemas['StudentQuestion']
export type QuizResponse = Schemas['Response']
export type Feedback = Schemas['Feedback']
export type LibraryItem = Schemas['LibraryItem']
export type Mark = Schemas['MarkView']
export type MarkColor = NonNullable<Schemas['MarkView']['color']>
export type ShelfSearch = Schemas['ShelfSearch']
export type VideoSummary = Schemas['VideoSummary']
export type VideoView = Schemas['VideoView']
export type VideoNote = Schemas['VideoNote']
export type VideoAdminView = Schemas['VideoAdminView']
export type VideoChapter = Schemas['VideoChapter']
export type Diagram = Schemas['PublishedDiagram']
export type DiagramBody = Schemas['DiagramBody']
export type MapNode = Schemas['MapNode']
export type MapEdge = Schemas['MapEdge']
export type TimelineEvent = Schemas['TimelineEvent']
export type TimelineUnit = DiagramBody['unit']
export type NodeGroup = NonNullable<Schemas['MapNode']['group']>
export type DiagramAdminView = Schemas['DiagramAdminView']
export type DiagramSummary = Schemas['DiagramSummary']
export type ClinicalKind = Schemas['ClinicalAdminView']['kind']
export type ClinicalAdminView = Schemas['ClinicalAdminView']
export type ClinicalVersion = Schemas['ClinicalVersionView']
export type ClinicalBody = Schemas['ClinicalBody']
export type ClinicalLinks = Schemas['ClinicalLinks']
export type ClinicalExtras = Schemas['ClinicalExtras']
export type ReviewSeal = Schemas['ReviewSeal']
export type CitedText = Schemas['CitedText']
export type CaseBody = Schemas['CaseBody']
export type CaseStep = Schemas['CaseStep']
export type CaseFact = Schemas['CaseFact']
export type CaseOption = Schemas['CaseOption']
export type CaseDecision = Schemas['CaseDecision']
export type CaseStage = CaseStep['stage']
export type ChoiceRating = NonNullable<CaseOption['rating']>
export type CaseIntro = Schemas['CaseIntro']
export type RunView = Schemas['RunView']
export type RunStep = Schemas['RunStep']
export type ChoiceTally = Schemas['ChoiceTally']
export type Evidence = Schemas['Evidence']
export type EvidenceLevel = NonNullable<Evidence['level']>
export type ExerciseParameter = Schemas['ExerciseParameter']
export type ParameterKind = ExerciseParameter['kind']
export type ProtocolBody = Schemas['ProtocolBody']
export type ProtocolPhase = Schemas['ProtocolPhase']
export type ProtocolExercise = Schemas['ProtocolExercise']
export type ProtocolView = Schemas['ProtocolView']

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message)
  }
}

const CSRF_COOKIE = '__Host-XSRF-TOKEN'

const cookie = (name: string) =>
  document.cookie
    .split('; ')
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1)

// Várias chamadas recebem 401 juntas quando o token vence: só uma renova, as outras esperam por ela.
let renewing: Promise<boolean> | undefined
async function renew(): Promise<boolean> {
  renewing ??= (async () => {
    const response = await fetch('/api/v1/auth/refresh', {
      method: 'POST',
      headers: { 'X-XSRF-TOKEN': decodeURIComponent(cookie(CSRF_COOKIE) ?? '') },
    })
    // Resposta que ninguém lê deixa a conexão presa no navegador.
    void response.body?.cancel()
    // Servidor caído não é sessão encerrada: vale como falta de rede, e a pessoa continua na conta.
    if (response.status >= 500) throw new TypeError(`Servidor fora do ar: ${response.status}`)
    // 409: outra aba renovou primeiro e o cookie novo já está no navegador.
    return response.ok || response.status === 409
  })().finally(() => {
    renewing = undefined
  })
  return renewing
}

/** O que qualquer visitante vê. O resto do cache é da pessoa que estava na conta. */
const PUBLIC_DATA = ['regions', 'sources', 'anatomy', 'auth-options', 'privacy-notice', 'ficha', 'diagrams']

/** Fim da sessão: a página esquece o que era da conta, para a próxima pessoa no mesmo computador não ver. */
export function forgetAccount(client: QueryClient) {
  // `me` fica no cache e vira visitante: quem está na tela o observa, e sem ele não saberia da saída.
  const keep = [...PUBLIC_DATA, 'me']
  client.removeQueries({ predicate: (query) => !keep.includes(String(query.queryKey[0])) })
  client.setQueryData(['me'], null)
}

/** Avisado quando a sessão acaba de vez, para a tela voltar ao estado de visitante. */
export const sessionEvents = new EventTarget()

function stamp(request: Request) {
  const token = cookie(CSRF_COOKIE)
  if (token && request.method !== 'GET') request.headers.set('X-XSRF-TOKEN', decodeURIComponent(token))
  return request
}

// Sem o cookie de CSRF, cada resposta traz um código diferente. Com vários pedidos juntos na primeira visita, o Firefox
// guardava um e mostrava outro à página, e a entrada era recusada. Um pedido busca o cookie; os outros esperam por ele.
let fetchingCookie: Promise<unknown> | undefined
function fetchWithCookie(request: Request): Promise<Response> {
  const response = globalThis.fetch(request)
  const settled = response.then(
    () => undefined,
    () => undefined,
  )
  fetchingCookie = settled
  void settled.then(() => {
    if (fetchingCookie === settled) fetchingCookie = undefined
  })
  return response
}

async function send(request: Request): Promise<Response> {
  while (!cookie(CSRF_COOKIE) && fetchingCookie) await fetchingCookie
  if (!cookie(CSRF_COOKIE)) {
    if (request.method === 'GET') return fetchWithCookie(request)
    // Envio sem o código é recusado: busca o cookie antes.
    void (await fetchWithCookie(new Request('/api/v1/auth/options'))).body?.cancel()
  }
  // O código entra por último: quem esperou o cookie só agora pode lê-lo.
  return globalThis.fetch(stamp(request))
}

/**
 * Do pedido à resposta do servidor, renovando a sessão quando ela vence. Vai uma cópia: o corpo de um pedido só pode ser
 * lido uma vez, e o reenvio usa o original.
 */
export async function network(request: Request): Promise<Response> {
  const response = await send(request.clone())
  if (response.status !== 401 || request.url.includes('/api/v1/auth/')) return response
  if (!(await renew())) {
    sessionEvents.dispatchEvent(new Event('ended'))
    // A sessão acabou, mas o que se lê sem conta continua valendo: pede de novo, agora como visitante.
    if (request.method !== 'GET') return response
    void response.body?.cancel()
    return fetch(new Request(request))
  }
  void response.body?.cancel()
  return fetch(stamp(new Request(request)))
}

let transport = network

/** O app sem internet entra aqui, entre as telas e a rede (`offline/engine.ts`). */
export function setTransport(next: typeof network) {
  transport = next
}

export const api = createClient<paths>({ baseUrl: '/', fetch: (request) => transport(request) })

interface Problem {
  code?: string
  detail?: string
}

const MESSAGES: Record<number, string> = {
  400: 'Confira os campos e tente de novo.',
  403: 'Sua conta não tem permissão para isto.',
  404: 'Não encontrado.',
  429: 'Tentativas demais. Espere alguns minutos.',
}

/** Erro da API vira mensagem para gente. O backend já escreve em português; aqui só se cobre o que ele não escreve. */
export function unwrap<T>({ data, error, response }: { data?: T; error?: unknown; response: Response }): T {
  if (response.ok) return data as T
  const problem = (error ?? {}) as Problem
  const message = problem.code
    ? (problem.detail ?? MESSAGES[response.status])
    : (MESSAGES[response.status] ?? 'Algo deu errado do nosso lado. Tente de novo.')
  throw new ApiError(response.status, problem.code, message ?? 'Algo deu errado.')
}

// Catálogo muda quando o servidor reinicia com conteúdo novo, não enquanto se estuda.
const staleTime = 10 * 60_000

export const regionsQuery = queryOptions({
  queryKey: ['regions'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/regions', { signal })),
})

export const sourcesQuery = queryOptions({
  queryKey: ['sources'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/sources', { signal })),
})

export const catalogQuery = queryOptions({
  queryKey: ['anatomy'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/anatomy/catalog', { signal })),
})

export const optionsQuery = queryOptions({
  queryKey: ['auth-options'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/auth/options', { signal })),
})

export const noticeQuery = queryOptions({
  queryKey: ['privacy-notice'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/auth/privacy-notice', { signal })),
})

/** `null` é visitante. Erro de rede continua erro: não confundir "sem internet" com "saiu da conta". */
export const meQuery = queryOptions({
  queryKey: ['me'],
  staleTime: 60_000,
  queryFn: async ({ signal }): Promise<Me | null> => {
    const result = await api.GET('/api/v1/me', { signal })
    if (result.response.status === 401) return null
    return unwrap(result)
  },
})

/** As estruturas com ficha publicada. O texto inteiro de cada uma vem na hora de ler. */
export const fichasQuery = queryOptions({
  queryKey: ['ficha'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/content/fichas', { signal })),
})

/** Ficha publicada de uma estrutura; `null` quando ainda não há. */
export const fichaQuery = (conceptId: string) =>
  queryOptions({
    queryKey: ['ficha', conceptId],
    staleTime,
    queryFn: async ({ signal }): Promise<PublishedFicha | null> => {
      const result = await api.GET('/api/v1/content/fichas/{conceptId}', {
        params: { path: { conceptId } },
        signal,
      })
      if (result.response.status === 404) return null
      return unwrap(result)
    },
  })

/** Filtros do estudo, com os nomes que vão na URL. */
export interface StudySearch {
  regiao?: string
  sistema?: string
  tema?: string
  tipo?: CardField
}

const studyQuery = (search: StudySearch) => ({
  regiao: search.regiao,
  sistema: search.sistema,
  tema: search.tema,
  tipo: search.tipo,
})

export const overviewQuery = (search: StudySearch) =>
  queryOptions({
    queryKey: ['study', 'overview', search],
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/study/overview', { params: { query: studyQuery(search) }, signal })),
  })

export const nextCardQuery = (search: StudySearch) =>
  queryOptions({
    queryKey: ['study', 'next', search],
    // A fila muda a cada resposta; nada de cache.
    staleTime: 0,
    gcTime: 0,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/study/next', { params: { query: studyQuery(search) }, signal })),
  })

export const statsQuery = queryOptions({
  queryKey: ['study', 'stats'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/study/stats', { signal })),
})

/** Filtros dos questionários, com os nomes que vão na URL. */
export interface QuizSearch {
  /** Só as questões de uma estrutura: é o "praticar" do laboratório. */
  estrutura?: string
  regiao?: string
  tema?: string
  tipo?: QuestionType
  dificuldade?: Difficulty
}

export const quizOverviewQuery = (search: QuizSearch) =>
  queryOptions({
    queryKey: ['quiz', 'overview', search],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/quiz/overview', {
          params: {
            query: {
              regiao: search.regiao,
              tema: search.tema,
              tipo: search.tipo,
              dificuldade: search.dificuldade,
              estrutura: search.estrutura,
            },
          },
          signal,
        }),
      ),
  })

export const attemptQuery = (id: string) =>
  queryOptions({
    queryKey: ['quiz', 'attempt', id],
    staleTime: 0,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/quiz/attempts/{id}', { params: { path: { id } }, signal })),
  })

export const quizStatsQuery = queryOptions({
  queryKey: ['quiz', 'stats'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/quiz/stats', { signal })),
})

export const libraryQuery = queryOptions({
  queryKey: ['library'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/library', { signal })),
})

export const marksQuery = (sourceId: string) =>
  queryOptions({
    queryKey: ['library', 'marks', sourceId],
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/library/{sourceId}/marks', { params: { path: { sourceId } }, signal })),
  })

export const videosQuery = queryOptions({
  queryKey: ['videos'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/videos', { signal })),
})

export const videoQuery = (id: string) =>
  queryOptions({
    queryKey: ['videos', id],
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/videos/{id}', { params: { path: { id } }, signal })),
  })

export const diagramsQuery = queryOptions({
  queryKey: ['diagrams'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/diagrams', { signal })),
})

export const diagramQuery = (id: string) =>
  queryOptions({
    queryKey: ['diagrams', id],
    staleTime,
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/diagrams/{id}', { params: { path: { id } }, signal })),
  })

export const casesQuery = queryOptions({
  queryKey: ['cases'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/cases', { signal })),
})

export const caseQuery = (id: string) =>
  queryOptions({
    queryKey: ['cases', id],
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/cases/{id}', { params: { path: { id } }, signal })),
  })

export const runQuery = (runId: string) =>
  queryOptions({
    queryKey: ['cases', 'run', runId],
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/cases/runs/{runId}', { params: { path: { runId } }, signal })),
  })

export const protocolsQuery = queryOptions({
  queryKey: ['protocols'],
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/protocols', { signal })),
})

export const protocolQuery = (id: string) =>
  queryOptions({
    queryKey: ['protocols', id],
    queryFn: async ({ signal }) =>
      unwrap(await api.GET('/api/v1/protocols/{id}', { params: { path: { id } }, signal })),
  })

export const modelUrl = (model: Model, light = false) =>
  `/api/v1/anatomy/models/${model.id}/${(light && model.light?.version) || model.version}.glb`
