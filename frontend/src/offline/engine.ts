import { type Catalog, type LibraryItem, type Me, modelUrl } from '../api/client'
import { type Content, Desk, type Pages, QUEUE } from './local'
import { findRoute, pdfName, type Route, STATIC } from './routes'
import { EMPTY, useOffline } from './status'
import type {
  AttemptCopy,
  LateAttempt,
  LateMark,
  LatePhase,
  LateReview,
  LateRun,
  ProgressCopy,
  Queued,
  SyncAnswer,
  SyncRequest,
} from './types'
import { Refusal } from './types'
import { Vault } from './vault'

/*
 * O motor do app sem internet (ADR-0021). Fica entre as telas e o servidor:
 * - sem cofre neste aparelho, só repassa o pedido, e nada é guardado;
 * - com cofre e com internet, quem responde é o servidor, e a cópia daqui acompanha;
 * - sem internet, ou com o servidor desligado, quem responde é o aparelho, e o que muda vai para a fila;
 * - quando o servidor volta, a fila vai primeiro. Até lá, o estudo segue pelo aparelho, para nada andar para trás.
 */
type Network = (request: Request) => Promise<Response>

const MODELS = 'modelos-v1'
/** O Cloudflare responde assim quando o computador do site está desligado. */
const UNREACHABLE = new Set([502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 530])
/** O pedido em si não serve: mandar igual de novo não adianta. */
const BROKEN = new Set([400, 413, 422])
const READ_LIMIT = 8_000
const WRITE_LIMIT = 15_000
const RETRY = 20_000
const LOCKED_FOR = 30 * 86_400_000
const REVIEWS_PER_TRIP = 200
const REST_PER_TRIP = 10
const MANY = 100
const SEEN_AT = 'em'
const FRESH = 6 * 3_600_000
const SYNC = '/api/v1/offline/sync'

const json = (body: unknown, status = 200) =>
  new Response(status === 204 ? null : JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  })

const offlineError = () =>
  json({ code: 'SEM_INTERNET', detail: 'Sem internet. Isto só funciona com conexão.' }, 503)

const quiet = (work: Promise<unknown>) => void work.catch((error) => console.warn('App sem internet:', error))

/** Quantas coisas de uma conta ainda não foram enviadas. Caixa que não abre não conta: não há como enviá-la. */
const waitingIn = async (vault: Vault) =>
  [...(await vault.list<Queued>(QUEUE).catch(() => new Map<string, Queued>())).values()].filter(
    (line) => !line.sent,
  ).length

/** Quem espera a rede não espera para sempre; quem desistiu do pedido continua desistindo. */
function limited(request: Request): Request {
  const copy = request.clone()
  // Navegador que ainda não junta sinais espera o tempo que a rede levar.
  if (!AbortSignal.any) return copy
  const limit = AbortSignal.timeout(request.method === 'GET' ? READ_LIMIT : WRITE_LIMIT)
  return new Request(copy, { signal: AbortSignal.any([request.signal, limit]) })
}

export class Engine {
  private desk: Desk | undefined
  /** Há cofre de alguma conta neste aparelho: só então vale a pena olhar quem entrou. */
  private anyVault = false
  private retryAt = 0
  private working: Promise<void> | undefined
  private pulling: ReturnType<typeof setTimeout> | undefined
  private readonly booted: Promise<void>

  constructor(
    private readonly network: Network,
    /** O servidor recebeu o que faltava: as telas podem perguntar de novo. */
    private readonly refreshed: () => void,
  ) {
    this.booted = this.boot().catch((error) => {
      // Navegação privada, cofre corrompido ou navegador antigo: o site funciona como antes, só que com internet.
      console.warn('App sem internet indisponível:', error)
    })
    addEventListener('online', () => this.knock())
    addEventListener('offline', () => this.lost())
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') this.knock()
      else if (this.pulling) this.pullSoon(0)
    })
    setInterval(() => {
      const { reachable, pending } = useOffline.getState()
      if (document.visibilityState === 'visible' && (!reachable || pending > 0)) this.knock()
    }, RETRY)
  }

  private async boot() {
    if (typeof indexedDB === 'undefined' || !crypto.subtle) return
    this.anyVault = (await Vault.accounts()).length > 0
    if (!this.anyVault) return
    await Vault.eraseForgotten(LOCKED_FOR)
    const owner = await Vault.owner()
    if (owner && !owner.locked) await this.use(owner.userId)
  }

  private async use(userId: string) {
    const vault = await Vault.of(userId)
    if (!vault) return
    this.desk?.close()
    const desk = new Desk(vault)
    let ready: boolean
    try {
      ready = Boolean((await desk.content()) && (await desk.progress()))
    } catch (error) {
      desk.close()
      // A caixa não abre com esta chave: estragou ou mexeram nela. Não serve para nada; melhor baixar de novo.
      if (error instanceof DOMException && error.name === 'OperationError') await Vault.erase(userId)
      throw error
    }
    desk.onChange = () => quiet(this.count(desk))
    this.desk = desk
    await Vault.setOwner(userId, false)
    useOffline.setState({ ...EMPTY, installed: true, ready, reachable: navigator.onLine })
    await this.count(desk)
  }

  private async count(desk: Desk) {
    const pending = (await desk.pending()).size
    if (this.desk === desk) useOffline.setState({ pending })
  }

  // Entre as telas e o servidor

  async through(request: Request): Promise<Response> {
    await this.booted
    const { pathname } = new URL(request.url)
    if (!this.desk) {
      const response = await this.network(request)
      if (this.anyVault && pathname === '/api/v1/me') await this.met(response.clone())
      return response
    }
    const found = findRoute(request.method, pathname)
    if (found && (this.away() || (found.route.personal && useOffline.getState().pending > 0))) {
      if (!this.away()) this.knock()
      const answer = await this.answer(found, request)
      if (answer) return answer
    }
    let response: Response
    try {
      response = await this.network(found ? limited(request) : request)
      if (UNREACHABLE.has(response.status)) throw new Error(`Servidor fora do ar: ${response.status}`)
    } catch (error) {
      if (request.signal.aborted) throw error
      this.lost()
      return (found && (await this.answer(found, request))) || offlineError()
    }
    this.found()
    if (response.status === 401 && !pathname.startsWith('/api/v1/auth/')) await this.lock()
    else if (pathname === '/api/v1/me') await this.met(response.clone())
    else if (response.ok) quiet(this.learn(found, request, response.clone()))
    return response
  }

  private away = () => !navigator.onLine || Date.now() < this.retryAt

  /** Responde daqui. Nulo quando o aparelho ainda não baixou o que precisa. */
  private async answer(
    found: { route: Route; params: string[] },
    request: Request,
  ): Promise<Response | null> {
    const { desk } = this
    if (!desk || !useOffline.getState().ready) return null
    try {
      const reply = await this.run(desk, found, request)
      if (reply.entry) await desk.add(reply.entry, false)
      if (reply.bytes) return new Response(reply.bytes, { headers: { 'content-type': 'application/pdf' } })
      return json(reply.body, reply.status)
    } catch (error) {
      if (error instanceof Refusal) return json({ code: error.code, detail: error.message }, error.status)
      throw error
    }
  }

  private async run(desk: Desk, { route, params }: { route: Route; params: string[] }, request: Request) {
    const text = request.method === 'GET' ? '' : await request.clone().text()
    const query = new URL(request.url).searchParams
    return route.run({ desk, params, query, body: text ? JSON.parse(text) : undefined })
  }

  /** O servidor respondeu: a cópia daqui acompanha, para a internet poder cair a qualquer hora. */
  private async learn(
    found: { route: Route; params: string[] } | undefined,
    request: Request,
    response: Response,
  ) {
    const { desk } = this
    const { pathname } = new URL(request.url)
    if (!desk) return
    if (pathname === '/api/v1/me/delete') return this.forget()
    if (!found) return
    if (request.method === 'GET') {
      const file = /^\/api\/v1\/library\/([^/]+)\/file$/.exec(pathname)
      // O PDF aberto uma vez fica no cofre, cifrado, para abrir sem internet.
      if (file?.[1]) await desk.vault.putBytes(pdfName(file[1]), await response.arrayBuffer())
      return
    }
    // A resposta de cartão tem a mesma conta aqui e lá: entra na cópia na hora, sem buscar tudo de novo.
    if (pathname === '/api/v1/study/reviews') {
      try {
        const reply = await this.run(desk, found, request)
        if (reply.entry) await desk.add(reply.entry, true)
        if ((await desk.queue()).size > MANY) this.pullSoon(4_000)
      } catch {
        // O cartão andou em outro aparelho, e a cópia daqui ficou para trás.
        this.pullSoon(300)
      }
      return
    }
    // As outras dependem de sorteios e textos do servidor: busca a cópia nova logo depois.
    this.pullSoon(request.method === 'POST' ? 300 : 4_000)
  }

  // Internet que cai e volta

  private lost() {
    if (!this.desk) return
    this.retryAt = Date.now() + RETRY
    useOffline.setState({ reachable: false })
  }

  private found() {
    this.retryAt = 0
    const { reachable, pending } = useOffline.getState()
    if (!reachable) useOffline.setState({ reachable: true })
    if (!reachable || pending > 0) quiet(this.sync())
  }

  /** Bate na porta do servidor. Se ele responder, a fila sai. */
  private knock() {
    if (!this.desk || !navigator.onLine) return
    const { reachable, pending } = useOffline.getState()
    if (reachable && pending === 0) return
    quiet(
      this.network(limited(new Request('/api/v1/auth/options'))).then(
        (response) => {
          if (response.ok) this.found()
          else this.lost()
        },
        () => this.lost(),
      ),
    )
  }

  private pullSoon(wait: number) {
    clearTimeout(this.pulling)
    this.pulling = setTimeout(() => {
      this.pulling = undefined
      const { desk } = this
      if (desk) quiet(this.alone(() => this.pull(desk)))
    }, wait)
  }

  /** Um de cada vez, em todas as abas: dois envios juntos não atrapalham o servidor, mas gastam à toa. */
  private alone(work: () => Promise<void>): Promise<void> {
    if (!navigator.locks) return work()
    return navigator.locks.request('fisionation-envio', work)
  }

  /** Manda a fila, depois busca a cópia nova. Pedir de novo enquanto um envio corre espera o mesmo. */
  sync(): Promise<void> {
    this.working ??= this.alone(() => this.send()).finally(() => {
      this.working = undefined
    })
    return this.working
  }

  private async send() {
    const { desk } = this
    if (!desk) return
    let refused = 0
    let alone = false
    for (;;) {
      const queue = await desk.pending()
      if (queue.size === 0) break
      const trip = tripOf(alone ? new Map([...queue].slice(0, 1)) : queue)
      const response = await this.network(
        limited(
          new Request(SYNC, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify(trip.request),
          }),
        ),
      )
      if (UNREACHABLE.has(response.status)) {
        this.lost()
        return
      }
      if (response.status === 401) return this.lock()
      if (BROKEN.has(response.status)) {
        // Um item estragado, ou grande demais, faz o servidor recusar a viagem inteira. Vai um por um, e só ele fica.
        if (alone) {
          await desk.vault.drop(...trip.lines.keys())
          desk.reload()
          refused++
        }
        alone = true
        continue
      }
      if (!response.ok) throw new Error(`O envio falhou: ${response.status}`)
      refused += refusals((await response.json()) as SyncAnswer)
      await desk.sent(trip.lines)
    }
    if (refused > 0) useOffline.setState((old) => ({ refused: old.refused + refused }))
    await this.pull(desk)
    this.refreshed()
  }

  private async pull(desk: Desk) {
    const askedAt = Date.now()
    const response = await this.network(limited(new Request('/api/v1/offline/progress')))
    if (response.status === 401) return this.lock()
    if (!response.ok) throw new Error(`O progresso não veio: ${response.status}`)
    const copy = (await response.json()) as ProgressCopy
    if (this.desk === desk) await desk.saveProgress(copy, askedAt)
  }

  // Conta

  /** Quem é a pessoa, dito pelo servidor. É aqui que o cofre abre, troca de dono ou se tranca. */
  private async met(response: Response) {
    if (!response.ok) return
    const me = (await response.json()) as Me
    if (this.desk?.vault.userId === me.id) {
      await this.keepPage('/api/v1/me', me)
      return
    }
    const owner = await Vault.owner()
    this.desk?.close()
    this.desk = undefined
    useOffline.setState(EMPTY)
    if (owner && owner.userId !== me.id) {
      // Outra pessoa entrou neste aparelho. O cofre da anterior se tranca já: nem sem internet ele abre para esta. Se não
      // há nada dela por enviar, some de vez.
      await Vault.setOwner(owner.userId, true)
      const before = await Vault.of(owner.userId)
      const waiting = before ? await waitingIn(before) : 0
      if (waiting === 0) await Vault.erase(owner.userId)
    }
    if (!(await Vault.of(me.id))) return
    await Vault.setOwner(me.id, false)
    await this.use(me.id)
    await this.keepPage('/api/v1/me', me)
    // O que ficou esperando esta pessoa voltar vai primeiro.
    quiet(this.sync().then(() => this.update()))
  }

  /** A sessão acabou sem a pessoa pedir. Os dados ficam cifrados e fora de vista até a mesma conta entrar de novo. */
  private async lock() {
    const { desk } = this
    if (!desk) return
    await Vault.setOwner(desk.vault.userId, true)
    desk.close()
    this.desk = undefined
    useOffline.setState(EMPTY)
  }

  /**
   * Antes de sair da conta: manda o que falta. Devolve quantas coisas ficariam para trás, e 0 quer dizer que pode sair.
   */
  async beforeLeaving(): Promise<number> {
    await this.booted
    if (!this.desk) return 0
    await this.sync().catch(() => {})
    return (await this.desk?.pending())?.size ?? 0
  }

  /** Saiu da conta: a chave e os dados dela somem deste aparelho. */
  async forget() {
    await this.booted
    const { desk } = this
    if (!desk) return
    clearTimeout(this.pulling)
    desk.close()
    this.desk = undefined
    useOffline.setState(EMPTY)
    await Vault.erase(desk.vault.userId)
    this.anyVault = (await Vault.accounts()).length > 0
  }

  // Baixar

  private async keepPage(url: string, body: unknown) {
    const { desk } = this
    if (!desk) return
    const pages = await desk.pages()
    if (pages && JSON.stringify(pages[url]) !== JSON.stringify(body))
      await desk.savePages({ ...pages, [url]: body })
  }

  /** Baixa tudo para esta conta. Pode ser chamado de novo: só busca o que mudou ou faltou. */
  async download(me: Me, light: boolean): Promise<void> {
    await this.booted
    if (useOffline.getState().download !== null) return
    useOffline.setState({ download: 0, problem: null })
    try {
      if (this.desk?.vault.userId !== me.id) {
        await Vault.create(me.id)
        await Vault.setOwner(me.id, false)
        this.anyVault = true
        await this.use(me.id)
        useOffline.setState({ download: 0 })
      }
      // Pede ao navegador para não apagar estes dados quando faltar espaço. O Firefox pergunta à pessoa, e o download não
      // espera pela resposta dela.
      void navigator.storage?.persist?.().catch(() => false)
      await this.update((done) => useOffline.setState({ download: done * 0.3 }))
      await this.models(light, (done) => useOffline.setState({ download: 0.3 + done * 0.7 }))
      useOffline.setState({ download: null, ready: true })
    } catch (error) {
      console.warn('Não baixou:', error)
      const full = error instanceof DOMException && error.name === 'QuotaExceededError'
      useOffline.setState({
        download: null,
        problem: full
          ? 'Falta espaço neste aparelho. Libere uns 50 MB e tente de novo.'
          : 'Não consegui baixar tudo. Confira a internet e tente de novo.',
      })
    }
  }

  /** Conteúdo, telas e progresso. O conteúdo só vem inteiro quando alguém publicou alguma coisa. */
  private async update(report: (done: number) => void = () => {}) {
    const { desk } = this
    if (!desk) return
    const ask = async (url: string, headers: Record<string, string> = {}) => {
      const response = await this.network(new Request(url, { headers, cache: 'no-store' }))
      if (!response.ok && response.status !== 304) throw new Error(`${url}: ${response.status}`)
      return response
    }
    const known = await desk.content()
    const pages: Pages = { [SEEN_AT]: Date.now() }
    let count = 0
    const step = () => report(++count / (STATIC.length + 2))
    await Promise.all(
      STATIC.map(async (url) => {
        pages[url] = await (await ask(url)).json()
        step()
      }),
    )
    const fresh = await ask('/api/v1/offline/content', known ? { 'If-None-Match': `"${known.version}"` } : {})
    if (fresh.status === 200) {
      const version = /[0-9a-f]{64}/.exec(fresh.headers.get('etag') ?? '')?.[0] ?? ''
      await desk.saveContent({ ...((await fresh.json()) as Omit<Content, 'version'>), version })
    }
    step()
    await desk.savePages(pages)
    await this.alone(() => this.pull(desk))
    step()
    await this.dropOldPdfs(desk, pages['/api/v1/library'] as LibraryItem[])
    if (this.desk === desk) useOffline.setState({ ready: true })
  }

  /** PDF que saiu do acervo, ou que foi fechado, sai também do aparelho. */
  private async dropOldPdfs(desk: Desk, items: LibraryItem[]) {
    const open = new Set(items.map((item) => pdfName(item.sourceId)))
    await desk.vault.drop(...(await desk.vault.names('pdf/')).filter((name) => !open.has(name)))
  }

  /** Os modelos 3D são públicos e iguais para todos: ficam no cache do navegador, que o `sw.ts` também lê. */
  private async models(light: boolean, report: (done: number) => void) {
    const catalog = (await this.desk?.pages())?.['/api/v1/anatomy/catalog'] as Catalog
    const urls = catalog.models.filter((model) => model.available).map((model) => modelUrl(model, light))
    const cache = await caches.open(MODELS)
    let done = 0
    const queue = [...urls]
    const worker = async () => {
      for (let url = queue.shift(); url; url = queue.shift()) {
        if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url)
        report(++done / urls.length)
      }
    }
    await Promise.all([worker(), worker(), worker()])
    const wanted = new Set(
      catalog.models
        .flatMap((m) => [modelUrl(m, true), modelUrl(m)])
        .map((url) => new URL(url, location.href).href),
    )
    for (const { url } of await cache.keys()) if (!wanted.has(url)) await cache.delete(url)
  }

  /** Ao abrir o app: vê se há conteúdo novo, sem segurar a tela. */
  freshen(light: () => boolean) {
    quiet(
      this.booted.then(async () => {
        if (!this.desk || !navigator.onLine || !useOffline.getState().ready) return
        const { desk } = this
        const pages = await desk.pages()
        await this.sync()
        // As telas fixas somam alguns megas: abrir o app várias vezes por dia não baixa tudo de novo.
        if (Date.now() - Number(pages?.[SEEN_AT] ?? 0) < FRESH) return
        await this.update()
        await this.models(light(), () => {})
      }),
    )
  }
}

// A viagem até o servidor

type Lines = Map<string, Queued>

const minutesOf = ({ startedAt, deadlineAt }: AttemptCopy) =>
  deadlineAt ? Math.max(1, Math.round((Date.parse(deadlineAt) - Date.parse(startedAt)) / 60_000)) : undefined

const lateAttempt = (attempt: AttemptCopy): LateAttempt => ({
  id: attempt.id,
  title: attempt.title,
  mode: attempt.mode,
  quizId: attempt.quizId,
  filters: attempt.filters,
  timeLimitMin: minutesOf(attempt),
  startedAt: attempt.startedAt,
  finishedAt: attempt.finishedAt,
  questions: attempt.questions.map(({ questionId, number, choices, rights, response, answeredAt }) => ({
    questionId,
    number,
    choices,
    rights,
    response,
    answeredAt,
  })),
})

/** Um tanto da fila, do mais antigo para o mais novo. O resto vai na próxima viagem. */
export function tripOf(
  queue: Lines,
  sentAt = new Date().toISOString(),
): { request: SyncRequest; lines: Lines } {
  const request = {
    sentAt,
    reviews: [] as LateReview[],
    attempts: [] as LateAttempt[],
    runs: [] as LateRun[],
    phases: [] as LatePhase[],
    marks: [] as LateMark[],
    settings: undefined as SyncRequest['settings'],
  }
  const lines: Lines = new Map()
  for (const [name, line] of queue) {
    if (line.kind === 'cartao') {
      if (request.reviews.length >= REVIEWS_PER_TRIP) continue
      request.reviews.push(line.value)
    } else if (line.kind === 'tentativa') {
      if (request.attempts.length >= REST_PER_TRIP) continue
      request.attempts.push(lateAttempt(line.value))
    } else if (line.kind === 'percurso') {
      if (request.runs.length >= REST_PER_TRIP) continue
      const { id, caseId, number, startedAt, answers } = line.value
      request.runs.push({ id, caseId, number, startedAt, answers })
    } else if (line.kind === 'fase') {
      if (request.phases.length >= REST_PER_TRIP) continue
      request.phases.push(line.value)
    } else if (line.kind === 'marca') {
      if (request.marks.length >= REST_PER_TRIP) continue
      const { id, sourceId, mark } = line.value
      request.marks.push({ id, sourceId, mark })
    } else request.settings = line.value
    lines.set(name, line)
  }
  return { request, lines }
}

const refusals = ({ reviews, attempts, runs, phases, marks, settings }: SyncAnswer) =>
  [...reviews, ...attempts, ...runs, ...phases, ...marks].filter((item) => item.status === 'RECUSADO')
    .length + (settings === 'RECUSADO' ? 1 : 0)
