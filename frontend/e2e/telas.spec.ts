import { expect, type Page, test } from '@playwright/test'
import { login } from './helpers'

const ADMIN = [
  '/admin',
  '/admin/conteudo',
  '/admin/cartoes',
  '/admin/questoes',
  '/admin/simulados',
  '/admin/videos',
  '/admin/mapas',
  '/admin/casos',
  '/admin/protocolos',
]

const overflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)

test('cada lugar do menu cabe em uma linha', async ({ page }) => {
  await page.goto('/')
  const places = page.getByRole('navigation', { name: 'Principal' }).getByRole('link')
  await expect(places).toHaveCount(5)
  const heights = await places.evaluateAll((links) =>
    links.map((link) => {
      const text = [...link.querySelectorAll('span')].find((s) => s.offsetParent !== null)
      return (text?.offsetHeight ?? 0) / Number.parseFloat(getComputedStyle(link).lineHeight)
    }),
  )
  for (const lines of heights) expect(lines).toBeLessThan(1.6)
})

test('telas da administração cabem na largura', async ({ page }) => {
  await login(page, 'admin@exemplo.test')
  for (const path of ADMIN) {
    await page.goto(path)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
    await expect(page.getByRole('navigation', { name: 'Administração' })).toBeVisible()
    expect(await overflow(page), path).toBeLessThanOrEqual(0)
  }
})

test('observação editorial aparece para o dono e não no Acervo', async ({ page }) => {
  await login(page, 'admin@exemplo.test')
  await page.goto('/admin/fontes')
  const list = page.getByRole('list', { name: 'Fontes cadastradas' })
  const row = list.getByRole('listitem').filter({ hasText: 'Z-Anatomy: termos' })
  await row.getByRole('button', { name: 'Editar e enviar PDF' }).click()
  const note = await row.getByLabel('Observação editorial').inputValue()
  expect(note).toContain('License.txt')
  expect(await overflow(page)).toBeLessThanOrEqual(0)

  await page.goto('/acervo')
  await expect(page.getByRole('heading', { name: 'Z-Anatomy: termos' })).toBeVisible()
  await expect(page.getByText(note)).toHaveCount(0)
})
