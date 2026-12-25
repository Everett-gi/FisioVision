import { expect, type Page, test } from '@playwright/test'
import { login, showAllPoints } from './helpers'

// Roda em todos os tamanhos: computador, celular em pé e deitado, tablet em pé e deitado (playwright.config.ts).
test.beforeEach(({ page }) => page.emulateMedia({ reducedMotion: 'reduce' }))

const PLACES = [
  '/',
  '/regioes/membros-inferiores',
  '/estudar',
  '/estudar/leitura',
  '/estudar/sessao',
  '/estudar/progresso',
  '/questoes',
  '/questoes/desempenho',
  '/acervo',
  '/acervo/marcacoes',
  '/mapas',
  '/casos',
  '/protocolos',
  '/videos',
  '/conta',
]

test('toda tela de estudo cabe na largura, e o menu não cobre o último botão', async ({ page }) => {
  test.setTimeout(90_000)
  await login(page, 'aluno@exemplo.test')
  for (const place of PLACES) {
    await page.goto(place)
    await expect(page.getByRole('heading', { level: 1 }).first(), place).toBeVisible()
    await expect(page.locator('main [role="status"]'), place).toHaveCount(0)
    const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    expect.soft(await wide(), `${place} estoura a largura`).toBeLessThanOrEqual(0)

    const covered = await page.evaluate(() => {
      const last = [...document.querySelectorAll<HTMLElement>('main a, main button, main input, main select')]
        .filter((element) => element.getClientRects().length > 0)
        .at(-1)
      // Como faz o navegador quando o foco chega nele: encostado na borda de baixo, com a folga de cada tela.
      last?.scrollIntoView({ block: 'end' })
      const box = last?.getClientRects()[0]
      if (!last || !box) return null
      const at = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)
      return at && (last.contains(at) || at.contains(last)) ? null : (last.textContent ?? 'sem nome')
    })
    expect.soft(covered, `${place}: o menu cobre o último botão`).toBeNull()
  }
})

test('entrada: os nomes das regiões não se cobrem e cabem na prancha', async ({ page, viewport }) => {
  const others = [
    { width: 360, height: 640 },
    { width: 640, height: 360 },
    { width: 1024, height: 768 },
  ]
  for (const size of [...(viewport ? [viewport] : []), ...others]) {
    await page.setViewportSize(size)
    await page.goto('/')
    const plate = page.getByRole('region', { name: 'Regiões do corpo' })
    await expect(plate.getByText('osso', { exact: false })).toHaveCount(4)
    const wrong = await plate.evaluate((section) => {
      const sheet = section.getBoundingClientRect()
      const boxes = [...section.querySelectorAll('a')].map((a) => ({ a, box: a.getBoundingClientRect() }))
      const out = boxes.filter(({ box }) => box.left < sheet.left - 1 || box.right > sheet.right + 1)
      const over = boxes.filter(({ box: p }, i) =>
        boxes.some(
          ({ box: q }, j) =>
            j > i &&
            Math.min(p.right, q.right) - Math.max(p.left, q.left) > 1 &&
            Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 1,
        ),
      )
      // A contagem é uma linha só. Onde não cabe, ela some (celular pequeno).
      const broken = boxes.filter(({ a }) => {
        const count = a.querySelector('span')
        return count
          ? count.offsetHeight > 1.6 * Number.parseFloat(getComputedStyle(count).lineHeight)
          : false
      })
      return [...out, ...over, ...broken].map(({ a }) => a.textContent)
    })
    expect(wrong, `${size.width}x${size.height}`).toEqual([])
  }
})

/** Botões que se cobrem e nomes embaixo de botão, no palco do laboratório. */
const clashes = (page: Page) =>
  page.getByRole('region', { name: 'Modelo 3D' }).evaluate((stage) => {
    const box = (element: Element) => element.getBoundingClientRect()
    const touch = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1
    const over = [...stage.querySelectorAll('[data-over-stage]')].filter((element) => box(element).width > 0)
    const names = [...stage.querySelectorAll('[data-kind] span')].filter((element) => box(element).width > 0)
    const word = (element: Element) => element.getAttribute('aria-label') ?? element.textContent?.slice(0, 30)
    return {
      names: names.length,
      covered: names.filter((n) => over.some((o) => touch(box(n), box(o)))).map(word),
      pairs: over.flatMap((a, i) =>
        over
          .slice(i + 1)
          .filter((b) => touch(box(a), box(b)))
          .map((b) => `${word(a)} e ${word(b)}`),
      ),
    }
  })

test('laboratório: nenhum nome embaixo de botão, nenhum botão em cima de outro, e palco com altura', async ({
  page,
}) => {
  test.slow()
  for (const bone of ['skeleton--femur', 'skeleton--scapula']) {
    for (const region of ['', '&regiao=membro-inferior']) {
      await page.goto(`/laboratorio?estrutura=${bone}&lado=direito${region}`)
      const stage = page.getByRole('region', { name: 'Modelo 3D' })
      await expect(stage.getByRole('toolbar', { name: 'Câmera' })).toBeVisible({ timeout: 30_000 })
      await expect(stage.getByRole('status')).toHaveCount(0, { timeout: 30_000 })
      await showAllPoints(page)
      // Nome aparece quando a câmera para: espera o primeiro antes de medir.
      await expect.poll(async () => (await clashes(page)).names, { timeout: 15_000 }).toBeGreaterThan(0)
      expect(await clashes(page), `${bone}${region}`).toMatchObject({ covered: [], pairs: [] })
      const share = await stage.evaluate((element) => element.clientHeight / innerHeight)
      expect(share, 'altura do palco').toBeGreaterThan(0.3)
    }
  }
})

test('laboratório: com a seta ligada, o dedo mostra os nomes, e tocar no nome abre a ficha', async ({
  page,
  browserName,
}) => {
  test.slow()
  await page.goto('/laboratorio?regiao=membro-inferior&camadas=esqueletico')
  const arrow = page.getByRole('button', { name: 'Usar o dedo como seta' })
  const finger = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  if (!finger) return expect(arrow).toBeHidden()
  // Toque de verdade, com o dedo arrastando, só existe no Chrome do Playwright.
  test.skip(browserName !== 'chromium', 'sem toque arrastado neste navegador')

  const stage = page.getByRole('region', { name: 'Modelo 3D' })
  await expect(stage.getByRole('toolbar', { name: 'Câmera' })).toBeVisible({ timeout: 30_000 })
  await expect(stage.getByRole('status')).toHaveCount(0, { timeout: 30_000 })
  await arrow.click()
  await expect(arrow).toHaveAttribute('aria-pressed', 'true')
  await expect(stage.getByRole('status')).toContainText('Passe o dedo')

  const box = await stage.locator('canvas').boundingBox()
  if (!box) throw new Error('canvas sem tamanho')
  const device = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', ...points: [number, number][]) =>
    device.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y], id) => ({ x, y, id })) })
  const name = stage.locator('button[data-tap="true"]')
  // A pose é fixa, mas a tela muda: atravessa as coxas até a seta, que fica acima do dedo, achar um osso.
  const y = box.y + box.height * 0.5
  await touch('touchStart', [box.x + box.width * 0.25, y])
  for (let step = 0.27; step <= 0.75 && !(await name.isVisible()); step += 0.01) {
    await touch('touchMove', [box.x + box.width * step, y])
    await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))
  }
  await touch('touchEnd')

  // O dedo saiu: o nome fica para ler, nada foi escolhido e o corpo não girou.
  await expect(name).toBeVisible()
  await expect(stage.getByRole('status')).toHaveCount(0)
  await expect(page).not.toHaveURL(/estrutura=/)
  await expect(stage.locator('[data-view]')).toHaveText('Anterior')
  const inside = await name.evaluate((element) => {
    const own = element.getBoundingClientRect()
    const area = element.parentElement?.getBoundingClientRect()
    return area && own.left >= area.left && own.right <= area.right && own.top >= area.top
  })
  expect(inside, 'o nome cabe no palco').toBe(true)

  const bone = await name.locator('strong').innerText()
  await name.tap()
  const detail = page.getByRole('region', { name: 'Estrutura escolhida' })
  await expect(detail.getByRole('heading', { level: 2 })).toHaveText(bone)
  await expect(name).toBeHidden()
})

test('laboratório: o aviso fica até o corpo aparecer', async ({ page }) => {
  // Atrasa a medida do palco, como num celular lento: os botões já estão lá, e o palco ainda está vazio.
  await page.addInitScript(() => {
    const Real = window.ResizeObserver
    window.ResizeObserver = class extends Real {
      constructor(tell: ResizeObserverCallback) {
        super((...all) => setTimeout(() => tell(...all), 3000))
      }
    }
  })
  await page.goto('/laboratorio?regiao=membro-inferior&camadas=esqueletico')
  const stage = page.getByRole('region', { name: 'Modelo 3D' })
  await expect(stage.getByRole('status')).toHaveText('Abrindo o 3D…', { timeout: 30_000 })
  await expect(stage.getByRole('toolbar', { name: 'Câmera' })).toBeVisible()
  await expect(stage.getByRole('status')).toHaveCount(0, { timeout: 30_000 })
})

test('instrução de mouse e de teclado só aparece para quem usa os dois', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  const finger = await page.evaluate(() => matchMedia('(pointer: coarse)').matches)
  await page.goto('/estudar/leitura')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByText(/mouse|Atalho|teclado/).filter({ visible: true })).toHaveCount(
    finger ? 0 : await page.getByText('Atalho: setas do teclado.').count(),
  )
  await page.goto('/laboratorio')
  const howTo = page.getByRole('region', { name: 'Como usar' })
  if (!(await howTo.isVisible())) return
  await expect(howTo.getByText('Passe o mouse', { exact: false })).toBeVisible({ visible: !finger })
  await expect(howTo.getByText('use dois dedos', { exact: false })).toBeVisible({ visible: finger })
})
