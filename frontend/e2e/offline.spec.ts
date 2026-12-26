import { expect, type Page, test } from '@playwright/test'
import { givePaidPlan, login } from './helpers'

// O guardião das telas (service worker) só vale aqui. Nos outros testes ele fica desligado: responderia no lugar do servidor.
test.use({ serviceWorkers: 'allow' })

/** Pedido à API com a sessão da página, como o app faz. */
const ask = <T>(page: Page, method: string, path: string, body?: unknown) =>
  page.evaluate(
    async ([method, path, body]) => {
      const token = decodeURIComponent(/__Host-XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '')
      const response = await fetch(`/api/v1${path}`, {
        method,
        headers: { 'content-type': 'application/json', 'X-XSRF-TOKEN': token },
        body: body ? JSON.stringify(body) : undefined,
      })
      const text = await response.text()
      if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text}`)
      return (text ? JSON.parse(text) : null) as unknown
    },
    [method, path, body] as const,
  ) as Promise<T>

/** O dono publica uma ficha de teste e o cartão dela. */
async function publishCard(owner: Page, answer: string): Promise<string> {
  const { concepts } = await ask<{ concepts: { id: string }[] }>(owner, 'GET', '/anatomy/catalog')
  const taken = new Set(
    (await ask<{ conceptId: string }[]>(owner, 'GET', '/admin/content/items')).map((i) => i.conceptId),
  )
  // Longe do começo da lista, que é de onde os outros testes tiram as estruturas deles.
  const free = concepts.filter((c) => c.id.startsWith('muscles--') && !taken.has(c.id))
  // No meio dos músculos há fáscias e bainhas, que não têm "ação": passa para a próxima.
  let id = ''
  for (let type = ''; type !== 'MUSCULO'; ) {
    const [concept] = free.splice(Math.floor(free.length * (0.3 + Math.random() * 0.6)), 1)
    const item = await ask<{ id: string; type: string }>(owner, 'POST', '/admin/content/fichas', {
      conceptId: concept?.id,
    })
    id = item.id
    type = item.type
  }
  await ask(owner, 'PUT', `/admin/content/items/${id}/draft`, {
    fields: { acao: answer },
    references: [{ field: 'acao', sourceId: 'z-anatomy-ta2', pageStart: 3, pageEnd: 3 }],
  })
  await ask(owner, 'POST', `/admin/content/items/${id}/publish`, { contentChange: false })
  const cards = await ask<{ id: string; itemId: string }[]>(
    owner,
    'GET',
    '/admin/content/cards?state=RASCUNHO',
  )
  const card = cards.find((c) => c.itemId === id)?.id ?? ''
  await ask(owner, 'POST', '/admin/content/cards/publish', { ids: [card] })
  return card
}

/** O que há guardado neste aparelho. */
const stored = (page: Page) =>
  page.evaluate(async () => {
    const names = (await indexedDB.databases()).map((d) => d.name)
    const worker = Boolean(await navigator.serviceWorker.getRegistration())
    const files: string[] = []
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys()) files.push(new URL(url).pathname)
    if (!names.includes('fisionation')) return { vault: false, keys: 0, text: '', worker, files }
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('fisionation')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const all = <T>(store: string) =>
      new Promise<T[]>((resolve) => {
        const request = db.transaction(store).objectStore(store).getAll()
        request.onsuccess = () => resolve(request.result as T[])
      })
    const boxes = await all<{ data: ArrayBuffer }>('caixas')
    const keys = await all<{ key: CryptoKey }>('chaves')
    db.close()
    if (keys.some(({ key }) => key.extractable)) throw new Error('A chave pode ser copiada')
    const text = boxes.map(({ data }) => new TextDecoder('latin1').decode(data)).join('')
    return { vault: true, keys: keys.length, text, worker, files }
  })

test('quem não baixou o app não guarda nada no aparelho', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  const arrow = page.getByRole('button', { name: 'Baixar o app para usar sem internet' })
  await expect(arrow).toBeVisible()
  // A setinha fica logo à esquerda de "Sair".
  const [left, right] = await Promise.all([
    arrow.boundingBox(),
    page.getByRole('button', { name: 'Sair' }).boundingBox(),
  ])
  expect((left?.x ?? 0) + (left?.width ?? 0)).toBeLessThanOrEqual((right?.x ?? 0) + 1)
  await page.goto('/estudar')
  expect(await stored(page)).toEqual({ vault: false, keys: 0, text: '', worker: false, files: [] })
})

test('o app baixado abre e estuda sem internet, envia depois, e sair apaga tudo', async ({
  browser,
  page,
  context,
}) => {
  test.setTimeout(150_000)
  const answer = `DEMO ação ${crypto.randomUUID()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  const card = await publishCard(owner, answer)
  // O limite de 20 cartões novos por dia é da conta, e outros testes também estudam com ela.
  await givePaidPlan(owner, 'aluno@exemplo.test')

  await login(page, 'aluno@exemplo.test')
  await ask(page, 'PUT', '/study/settings', { newPerDay: 200, reviewsPerDay: 200 })
  await page.getByRole('button', { name: 'Baixar o app para usar sem internet' }).click()
  await expect(page.getByText('Pronto: dá para estudar sem internet neste aparelho.')).toBeVisible({
    timeout: 60_000,
  })
  await page.getByRole('button', { name: 'Entendi' }).click()
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  const saved = await stored(page)
  expect(saved.keys).toBe(1)
  for (const secret of ['aluno@exemplo.test', answer, 'DEMO']) expect(saved.text).not.toContain(secret)
  // Da API, só os modelos 3D, que são públicos, ficam em claro.
  expect(
    saved.files.filter((f) => f.startsWith('/api/') && !f.startsWith('/api/v1/anatomy/models/')),
  ).toEqual([])
  expect(saved.files).toContain('/index.html')

  await context.setOffline(true)
  await page.goto('/estudar/sessao?tipo=ACAO')
  for (let i = 0; i < 80; i++) {
    await page.getByRole('button', { name: 'Mostrar resposta' }).click()
    const found = await page.getByText(answer).isVisible()
    await page.getByRole('button', { name: /^Fácil/ }).click()
    // Espera a resposta ser guardada: fechar a página no mesmo instante do toque é mais rápido do que gente consegue.
    if (found) {
      await expect(page.getByText(answer)).toBeHidden()
      break
    }
  }
  const away = page.getByRole('button', { name: /^Sem internet/ })
  await expect(away).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sair' })).toBeDisabled()
  // Fechar e abrir de novo, ainda sem internet: nada se perdeu.
  await page.goto('/estudar/progresso')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await away.click()
  await expect(page.getByText(/internet para ser enviada/)).toBeVisible()
  await page.getByRole('button', { name: 'Entendi' }).click()

  await context.setOffline(false)
  await expect(page.getByRole('button', { name: 'Baixar o app para usar sem internet' })).toBeVisible({
    timeout: 45_000,
  })
  const { study } = await ask<{ study: { cards: { cardId: string }[] } }>(page, 'GET', '/offline/progress')
  expect(study.cards.map((c) => c.cardId)).toContain(card)

  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('banner').getByRole('link', { name: 'Entrar' })).toBeVisible()
  await expect(page).toHaveURL('/')
  const after = await stored(page)
  expect(after.keys).toBe(0)
  expect(after.text).toBe('')
})

test('sessão que acaba tranca o cofre, e outra pessoa no mesmo aparelho não o abre', async ({
  page,
  context,
}) => {
  test.setTimeout(90_000)
  const arrow = page.getByRole('button', { name: 'Baixar o app para usar sem internet' })
  const visitor = page.getByRole('banner').getByRole('link', { name: 'Entrar' })
  const progress = page.getByRole('heading', { name: 'Entre para estudar' })
  await login(page, 'aluno@exemplo.test')
  await arrow.click()
  await expect(page.getByText('Pronto: dá para estudar sem internet neste aparelho.')).toBeVisible({
    timeout: 60_000,
  })
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

  // A sessão some sem a pessoa pedir, como quando ela é encerrada de outro aparelho.
  await context.clearCookies()
  await page.goto('/estudar')
  await expect(visitor).toBeVisible()
  await context.setOffline(true)
  await page.goto('/estudar')
  await expect(progress).toBeVisible()
  await context.setOffline(false)

  // Entra outra conta. A cópia da anterior não tem nada por enviar, então some.
  await login(page, 'admin@exemplo.test')
  await expect(arrow).toBeVisible()
  expect((await stored(page)).keys).toBe(0)
  await context.setOffline(true)
  await page.goto('/estudar')
  await expect(progress).toBeVisible()
  await context.setOffline(false)
})
