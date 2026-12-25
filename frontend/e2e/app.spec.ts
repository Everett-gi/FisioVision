import AxeBuilder from '@axe-core/playwright'
import { expect, test } from '@playwright/test'
import { openFold } from './helpers'

const PAGES = [
  ['início', '/'],
  ['região', '/regioes/membros-superiores'],
  ['laboratório', '/laboratorio?regiao=membros-superiores&estrutura=skeleton--humerus'],
  ['laboratório sem escolha', '/laboratorio'],
  ['cartões de leitura', '/estudar/leitura'],
  ['acervo', '/acervo'],
] as const

for (const [name, path] of PAGES) {
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`${name} no tema ${colorScheme} passa no axe e não rola para o lado`, async ({ page }) => {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.goto(path)
      // Antes do título, a página ainda está vazia, e o axe não teria o que olhar.
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 15_000 })
      await expect(page.getByRole('status')).toHaveCount(0, { timeout: 20_000 })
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
  await expect(detail.getByRole('heading', { level: 2 })).toHaveText('Deltoide')
  await expect(detail.getByRole('link', { name: /Z-Anatomy/ })).toHaveCount(0)
  const sources = await openFold(page, 'Fontes')
  await expect(sources.getByText('Conferido', { exact: true })).toBeVisible()
  // A primeira citação é a do nome; se houver ficha publicada, as dos campos vêm depois.
  await sources
    .getByRole('link', { name: /Z-Anatomy.*item 2452/ })
    .first()
    .click()
  await expect(page).toHaveURL(/acervo#z-anatomy-ta2$/)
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
  await expect(page.getByRole('heading', { name: /Z-Anatomy: termos/ })).toBeVisible()
})

test('endereço errado leva de volta', async ({ page }) => {
  await page.goto('/regioes/quinta-regiao')
  await expect(page.getByRole('heading', { name: 'Esta região não existe' })).toBeVisible()
  await page.goto('/nao-existe')
  await page.getByRole('link', { name: 'Voltar ao início' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Que parte do corpo você vai estudar?')
})
