import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'

const PAGES = [
  ['início', '/'],
  ['região', '/regioes/membros-superiores'],
  ['laboratório', '/laboratorio?regiao=membros-superiores&estrutura=skeleton--humerus'],
  ['acervo', '/acervo'],
] as const

const item = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

for (const [name, path] of PAGES) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${name} no tema ${colorScheme} passa no axe e não rola para o lado`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.goto(path)
      await expect(page.getByRole('status')).toHaveCount(0)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
        .analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow).toBeLessThanOrEqual(0)
    })
  }
}

test('da região do corpo até a fonte que cita a estrutura', async ({ page }) => {
  await page.goto('/')
  const regions = page.getByRole('region', { name: 'Regiões do corpo' }).getByRole('link')
  await expect(regions).toHaveText([
    /^Cabeça e pescoço/,
    /^Tronco/,
    /^Membros superiores/,
    /^Membros inferiores/,
  ])

  await regions.nth(2).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Membros superiores')
  await page.getByRole('link', { name: 'Deltoide' }).click()

  const detail = page.getByRole('region', { name: 'Estrutura escolhida' })
  await expect(detail.getByRole('heading')).toHaveText('Deltoide')
  await expect(detail.getByText('Aguarda revisão')).toBeVisible()
  // A primeira citação é a do nome; se houver ficha publicada, as dos campos vêm depois.
  await detail
    .getByRole('link', { name: /aula 6, p\. 28/ })
    .first()
    .click()
  await expect(page).toHaveURL(/acervo#aula-6-morfofisiologia$/)
})

test('laboratório inteiro funciona pelo teclado, com a escolha na URL', async ({ page }) => {
  await page.goto('/laboratorio')
  await page.getByRole('searchbox', { name: 'Buscar estrutura' }).fill('umero')
  await expect(page.getByText('1 estrutura', { exact: true })).toBeVisible()
  await item(page, 'Úmero').focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/estrutura=skeleton--humerus/)

  await page.reload()
  const detail = page.getByRole('region', { name: 'Estrutura escolhida' })
  await expect(detail.getByRole('heading')).toHaveText('Úmero')
  await detail.getByRole('button', { name: 'Isolar' }).press('Enter')
  await expect(detail.getByRole('button', { name: 'Mostrar o entorno' })).toBeVisible()

  await detail.getByRole('button', { name: 'Ocultar' }).press('Enter')
  await expect(detail).toHaveCount(0)
  await page.getByRole('button', { name: 'Mostrar 1 oculta' }).press('Enter')
  await expect(page.getByRole('button', { name: /oculta/ })).toHaveCount(0)
})

test('tocar no modelo escolhe a estrutura', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto('/laboratorio?regiao=membros-inferiores')
  const stage = page.getByRole('region', { name: 'Modelo 3D' })
  await expect(stage.getByRole('toolbar')).toBeVisible()
  await expect(stage.getByText('Baixando o modelo 3D…')).toHaveCount(0)
  const box = await stage.locator('canvas').boundingBox()
  if (!box) throw new Error('canvas sem tamanho')

  // A pose do modelo é fixa, mas a tela muda: varre uma linha na altura das coxas até acertar um osso.
  const detail = page.getByRole('region', { name: 'Estrutura escolhida' })
  for (let step = 0.3; step <= 0.5 && !(await detail.isVisible()); step += 0.02) {
    await page.mouse.click(box.x + box.width * step, box.y + box.height * 0.42)
  }
  await expect(detail).toBeVisible()
  await expect(page).toHaveURL(/estrutura=skeleton--/)
})

test('sem WebGL, a lista e as fontes continuam', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null
  })
  await page.goto('/laboratorio')
  await expect(page.getByText('Este navegador não abre 3D.', { exact: false })).toBeVisible()
  await item(page, 'Fêmur').click()
  await expect(page.getByRole('link', { name: /aparelho locomotor, p\. 58/ })).toBeVisible()
})

test('modelo que falha avisa e deixa tentar de novo', async ({ page }) => {
  let broken = true
  await page.route('**/*.glb', (route) => (broken ? route.abort() : route.continue()))
  await page.goto('/laboratorio')
  const stage = page.getByRole('region', { name: 'Modelo 3D' })
  await expect(stage.getByText('O modelo 3D não baixou.', { exact: false })).toBeVisible()
  broken = false
  await stage.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(stage.getByRole('toolbar')).toBeVisible()
})

test('API fora do ar mostra erro com saída', async ({ page }) => {
  let down = true
  await page.route('**/api/v1/sources', (route) => (down ? route.abort() : route.continue()))
  await page.goto('/acervo')
  await expect(page.getByRole('heading', { name: 'Não consegui carregar o acervo' })).toBeVisible({
    timeout: 15_000,
  })
  down = false
  await page.getByRole('button', { name: 'Tentar de novo' }).click()
  await expect(page.getByRole('heading', { name: /Guia ilustrado/ })).toBeVisible()
})

test('endereço errado leva de volta', async ({ page }) => {
  await page.goto('/regioes/quinta-regiao')
  await expect(page.getByRole('heading', { name: 'Esta região não existe' })).toBeVisible()
  await page.goto('/nao-existe')
  await page.getByRole('link', { name: 'Voltar ao início' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Que parte do corpo você vai estudar?')
})
