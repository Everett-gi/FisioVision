/// <reference lib="webworker" />
/*
 * O guardião das telas: com ele, o app abre sem internet (ADR-0021). Guarda só o que é público e igual para todos: as telas
 * do app e os modelos 3D. Pedido da API passa direto e nunca é guardado aqui; o que é da pessoa fica cifrado no cofre
 * (`offline/vault.ts`). Só existe no aparelho de quem baixou o app.
 */
declare const self: ServiceWorkerGlobalScope
/** Trocados na montagem, em `vite.config.ts`. */
declare const __ARQUIVOS__: string[]
declare const __VERSAO__: string

const SCREENS = `telas-${__VERSAO__}`
const MODELS = 'modelos-v1'
const MODEL = /^\/api\/v1\/anatomy\/models\/([^/]+)\//
/** Rede ruim não segura a abertura do app: passado isto, abre o que está guardado. */
const PATIENCE = 4_000
/** O endereço já diz qual é o arquivo. O cabeçalho `Vary` do servidor faria o guardado não ser reconhecido. */
const SAME = { ignoreVary: true }

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SCREENS)
      .then((cache) => cache.addAll(__ARQUIVOS__.map((url) => new Request(url, { cache: 'reload' })))),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const old = (await caches.keys()).filter((name) => name.startsWith('telas-') && name !== SCREENS)
      await Promise.all(old.map((name) => caches.delete(name)))
      // A página que acabou de baixar o app já passa a ser atendida por aqui.
      await self.clients.claim()
    })(),
  )
})

/** Página: a do servidor, se ele responder logo; senão, a guardada. */
async function page(request: Request): Promise<Response> {
  const saved = () => caches.match('/index.html', { cacheName: SCREENS, ...SAME })
  try {
    const response = await fetch(request, { signal: AbortSignal.timeout(PATIENCE) })
    // Computador do site desligado: o Cloudflare responde com uma página de erro dele.
    if (response.status < 500) return response
    return (await saved()) ?? response
  } catch {
    return (await saved()) ?? Response.error()
  }
}

/** Modelo 3D: o endereço leva a versão, então o guardado nunca fica velho. Falta a qualidade pedida? Serve a outra. */
async function model(request: Request, id: string): Promise<Response> {
  const cache = await caches.open(MODELS)
  const saved = await cache.match(request, SAME)
  if (saved) return saved
  try {
    const response = await fetch(request)
    if (response.status === 200) await cache.put(request, response.clone())
    if (response.status < 500) return response
  } catch {
    // Sem rede: procura abaixo.
  }
  const other = (await cache.keys()).find(({ url }) => MODEL.exec(new URL(url).pathname)?.[1] === id)
  return (other && (await cache.match(other, SAME))) ?? Response.error()
}

async function file(request: Request): Promise<Response> {
  return (await caches.match(request, { cacheName: SCREENS, ignoreSearch: true, ...SAME })) ?? fetch(request)
}

self.addEventListener('fetch', (event) => {
  const { request } = event
  const url = new URL(request.url)
  if (request.method !== 'GET' || url.origin !== self.location.origin) return
  const wanted = MODEL.exec(url.pathname)
  if (wanted?.[1]) event.respondWith(model(request, wanted[1]))
  else if (url.pathname.startsWith('/api/')) return
  else if (request.mode === 'navigate') event.respondWith(page(request))
  else event.respondWith(file(request))
})
