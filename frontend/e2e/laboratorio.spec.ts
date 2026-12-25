import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { findStructure, openFold, showAllPoints } from './helpers'

const detail = (page: Page) => page.getByRole('region', { name: 'Estrutura escolhida' })
const stage = (page: Page) => page.getByRole('region', { name: 'Modelo 3D' })

/** No celular os painéis da esquerda abrem de baixo, por dois botões. */
async function openSheet(page: Page, name: 'Camadas e ferramentas' | 'Índice') {
  const button = page.getByRole('button', { name, exact: true })
  if (await button.isVisible()) await button.click()
  else if (name === 'Índice') await page.getByRole('button', { name: 'Índice de estruturas' }).click()
}

async function modelsReady(page: Page) {
  await expect(stage(page).getByRole('toolbar', { name: 'Câmera' })).toBeVisible({ timeout: 30_000 })
  await expect(stage(page).getByRole('status')).toHaveCount(0, { timeout: 30_000 })
  // O canvas nasce com 300x150 e só cresce depois de medir o palco. Antes disso, o toque cai fora do corpo.
  const fills = () =>
    stage(page).evaluate((area) => {
      const canvas = area.querySelector('canvas')
      const gap = (side: 'clientWidth' | 'clientHeight') => Math.abs((canvas?.[side] ?? 0) - area[side])
      return gap('clientWidth') <= 1 && gap('clientHeight') <= 1
    })
  await expect.poll(fills, { message: 'o canvas ocupa o palco', timeout: 30_000 }).toBe(true)
}

// Sem placa de vídeo, como no CI, desenhar o corpo demora.
test.slow()

test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }))

test('funciona pelo teclado, com a escolha no endereço', async ({ page }) => {
  await page.goto('/laboratorio')
  await findStructure(page, 'Úmero')
  await expect(page).toHaveURL(/estrutura=skeleton--humerus/)

  await page.reload()
  await expect(detail(page).getByRole('heading', { level: 2 })).toHaveText('Úmero')
  const isolate = detail(page).getByRole('button', { name: 'Isolar' })
  await isolate.press('Enter')
  await expect(isolate).toHaveAttribute('aria-pressed', 'true')

  await detail(page).getByRole('button', { name: 'Esconder' }).press('Enter')
  await expect(detail(page)).toHaveCount(0)
  await openSheet(page, 'Camadas e ferramentas')
  await page.getByRole('button', { name: 'Mostrar tudo (1)' }).press('Enter')
  await expect(page.getByRole('button', { name: 'Mostrar tudo' })).toBeDisabled()
})

test('tocar no modelo escolhe a estrutura', async ({ page }) => {
  await page.goto('/laboratorio?regiao=membro-inferior&camadas=esqueletico')
  await modelsReady(page)
  const box = await stage(page).locator('canvas').boundingBox()
  if (!box) throw new Error('canvas sem tamanho')
  // A pose do modelo é fixa, mas a tela muda: varre uma linha na altura das coxas até acertar um osso.
  for (let step = 0.25; step <= 0.5 && !(await detail(page).isVisible()); step += 0.02) {
    await page.mouse.click(box.x + box.width * step, box.y + box.height * 0.35)
  }
  await expect(detail(page)).toBeVisible()
  await expect(page).toHaveURL(/estrutura=skeleton--/)
})

test('articulação aparece com a região escolhida, e não só no corpo todo', async ({ page }) => {
  await page.goto('/laboratorio?regiao=membro-inferior&camadas=articular')
  await modelsReady(page)
  await openSheet(page, 'Índice')
  await page.getByRole('combobox', { name: 'Sistema do índice' }).selectOption('articular')
  const ligament = page.getByRole('button', { name: 'Ligamento cruzado anterior', exact: true })
  await ligament.click()
  await expect(page).toHaveURL(/estrutura=joints--anterior-cruciate-ligament/)
  await expect(page).toHaveURL(/regiao=membro-inferior/)
  await expect(detail(page)).toContainText('Ligamentum cruciatum anterius')
})

test('o osso abre sem pontos, e cada acidente aparece só quando escolhido', async ({ page }) => {
  await page.goto('/laboratorio?estrutura=skeleton--femur&lado=direito')
  await modelsReady(page)
  const points = stage(page).locator('[data-kind="acidente"]')
  await expect(points).toHaveCount(0)

  const landmarks = await openFold(page, 'Acidentes ósseos')
  const choice = (name: string) => landmarks.getByRole('button', { name, exact: true })
  await choice('Trocanter maior').click()
  await expect(page).toHaveURL(/acidente=femur--trocanter-maior/)
  await expect(stage(page).locator('[data-chosen="true"]')).toHaveText('Trocanter maior')
  await expect(points).toHaveCount(1)

  await choice('Trocanter menor').click()
  await expect(points).toHaveCount(2)
  await choice('Trocanter maior').click()
  await expect(points).toHaveText(['Trocanter menor'])

  await choice('Mostrar todos').click()
  const listed = await landmarks.getByRole('listitem').count()
  await expect(points).toHaveCount(listed)
  await choice('Esconder todos').click()
  await expect(points).toHaveCount(0)
})

test('camadas, opacidade e corte: o endereço guarda, e o corte diz o que atravessa', async ({ page }) => {
  await page.goto('/laboratorio')
  await modelsReady(page)
  await openSheet(page, 'Camadas e ferramentas')
  await page.getByRole('button', { name: 'Neuro', exact: true }).click()
  await expect(page.getByRole('checkbox', { name: 'Nervoso', exact: true })).toBeChecked()
  await expect(page).toHaveURL(/camadas=[^&]*nervoso/)
  await page.getByRole('slider', { name: 'Opacidade do sistema Esquelético' }).fill('40')
  await expect(page).toHaveURL(/esqueletico\.40/)

  await page.getByRole('button', { name: 'Plano de corte' }).click()
  await page.getByRole('checkbox', { name: 'Ativar corte' }).check()
  await expect(page.getByText(/^\d+ estruturas neste corte$/)).toBeVisible({ timeout: 15_000 })
  await expect(page.locator('summary', { hasText: /Esquelético \(\d+\)/ })).toBeVisible()
})

test('sem WebGL, o índice e as fontes continuam', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('/laboratorio')
  await expect(page.getByText('Este navegador não abre 3D.', { exact: false })).toBeVisible()
  const index = page.getByRole('button', { name: 'Índice', exact: true })
  if (await index.isVisible()) await index.click()
  await page.getByRole('button', { name: 'Fêmur', exact: true }).click()
  const sources = await openFold(page, 'Fontes')
  await expect(sources.getByRole('link', { name: /Z-Anatomy.*item 1360/ }).first()).toBeVisible()
})

test('3D que falha na hora de desenhar vira a figura, avisa e deixa tentar de novo', async ({ page }) => {
  // O navegador diz que tem WebGL, mas recusa o do palco: visto no Safari do Mac e do iPhone. Às vezes passa sozinho.
  await page.addInitScript(() => {
    const real = HTMLCanvasElement.prototype.getContext as (...args: unknown[]) => RenderingContext | null
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      const refused = String(args[0]).startsWith('webgl') && this.isConnected && !('passou' in window)
      return refused ? null : real.apply(this, args)
    } as typeof HTMLCanvasElement.prototype.getContext
  })
  await page.goto('/laboratorio')
  await expect(page.getByText('O 3D não abriu.', { exact: false })).toBeVisible({ timeout: 30_000 })
  const camera = page.getByRole('toolbar', { name: 'Câmera' })
  await expect(camera).toHaveCount(0)
  await expect(stage(page).getByText('Vista')).toBeHidden()

  await page.evaluate(() => Object.assign(window, { passou: true }))
  await stage(page).getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(camera).toBeVisible({ timeout: 30_000 })
  await expect(page.getByText('O 3D não abriu.', { exact: false })).toHaveCount(0)
})

test('modelo que falha avisa e deixa tentar de novo', async ({ page }) => {
  let broken = true
  await page.route('**/*.glb', (route) => (broken ? route.abort() : route.continue()))
  await page.goto('/laboratorio')
  // O app ainda tenta mais uma vez sozinho antes de avisar.
  await expect(stage(page).getByText('Um modelo 3D não baixou.', { exact: false })).toBeVisible({
    timeout: 20_000,
  })
  broken = false
  await stage(page).getByRole('button', { name: 'Tentar de novo' }).click()
  await modelsReady(page)
})

test('busca aberta, corte e nomes no palco passam no axe', async ({ page }) => {
  await page.goto('/laboratorio?estrutura=skeleton--scapula&lado=direito')
  await modelsReady(page)
  await showAllPoints(page)
  await openSheet(page, 'Camadas e ferramentas')
  await page.getByRole('button', { name: 'Plano de corte' }).click()
  await page.getByRole('checkbox', { name: 'Ativar corte' }).check()
  await expect(page.getByText(/estruturas? neste corte$/)).toBeVisible()
  // Rolado, o botão de fechar do celular cobre um pedaço do que passa por baixo dele, como todo cabeçalho fixo.
  await page
    .getByRole('complementary', { name: 'Camadas e ferramentas' })
    .evaluate((panel) => panel.scrollTo(0, 0))
  await page.keyboard.press('/')
  await page.getByRole('combobox', { name: 'Buscar estrutura' }).fill('radial')
  await expect(page.getByRole('listbox', { name: 'Estruturas encontradas' })).toBeVisible()
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
})

test('ficha de nervo mostra os campos dela, quem conferiu e o grupo', async ({ page }) => {
  const ficha = {
    conceptId: 'nerves--sural-nerve',
    type: 'NERVO',
    group: 'nervos da pele da perna',
    number: 1,
    publishedAt: '2026-12-26T12:00:00Z',
    aiCheckedOn: '2026-12-26',
    fields: { sente: 'DEMO sente.', pratica: 'DEMO prática.' },
    references: [],
  }
  await page.route('**/api/v1/content/fichas', (route) =>
    route.fulfill({ json: [{ conceptId: ficha.conceptId, fields: {} }] }),
  )
  await page.route('**/api/v1/content/fichas/nerves--sural-nerve', (route) => route.fulfill({ json: ficha }))
  for (const url of [
    '/laboratorio?estrutura=nerves--sural-nerve',
    '/estudar/leitura?sistema=nervoso&estrutura=nerves--sural-nerve',
  ]) {
    await page.goto(url)
    // O que serve para a fisioterapia vem primeiro.
    await expect(page.locator('dl dt').filter({ hasText: /^(Na fisioterapia|O que sente)$/ })).toHaveText([
      'Na fisioterapia',
      'O que sente',
    ])
    await expect(page.getByText('Conferido com base nas fontes presentes no acervo.')).toBeVisible()
    await expect(page.getByText('nervos da pele da perna')).toBeVisible()
  }
})

test('ficha com duas fontes no mesmo campo: cada link tem espaço para o dedo', async ({ page }) => {
  const ficha = {
    conceptId: 'skeleton--scapula',
    type: 'OSSO',
    number: 1,
    publishedAt: '2026-12-23T12:00:00Z',
    // O nome com link fica bem em cima da primeira fonte: também é vizinho dela.
    fields: { origem: 'Extensor longo do polegar. DEMO.' },
    // Nomes curtos, que cabem numa linha só: é aí que um link encosta no outro.
    references: ['hands-on-anatomy', 'openstax-anatomia-2e'].map((sourceId) => ({
      field: 'origem',
      sourceId,
      pageStart: 3,
      pageEnd: 3,
    })),
  }
  await page.route('**/api/v1/content/fichas', (route) => route.fulfill({ json: [ficha] }))
  await page.route('**/api/v1/content/fichas/skeleton--scapula', (route) => route.fulfill({ json: ficha }))
  // As fontes ligadas, como fica guardado no aparelho de quem as quer sempre.
  await page.addInitScript(() =>
    localStorage.setItem('fontes', JSON.stringify({ state: { shown: true }, version: 0 })),
  )
  for (const url of [
    '/laboratorio?estrutura=skeleton--scapula',
    '/estudar/leitura?estrutura=skeleton--scapula',
  ]) {
    await page.goto(url)
    await expect(page.getByRole('link', { name: 'Hands-on Anatomy, p. 3' })).toBeVisible()
    await expect(
      page.locator('dl').getByRole('link', { name: 'Extensor longo do polegar', exact: true }),
    ).toBeVisible()
    const { violations } = await new AxeBuilder({ page }).include('dl').withRules(['target-size']).analyze()
    expect
      .soft(violations.map((v) => `${url} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`))
      .toEqual([])
    const heights = await page
      .locator('dl a')
      .filter({ hasText: /, (p\.|item) 3$/ })
      .evaluateAll((links) => links.map((a) => a.getBoundingClientRect().height))
    expect.soft(heights).toHaveLength(2)
    expect.soft(Math.min(...heights), url).toBeGreaterThanOrEqual(24)
  }
})
