import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { login, showSources } from './helpers'

async function axe(page: Page) {
  for (const colorScheme of ['dark', 'light'] as const) {
    // Sem movimento: com ele, a cor de fundo ainda está mudando de tema quando o axe mede.
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const { violations } = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
      .analyze()
    expect(
      violations.map((v) => `${colorScheme} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`),
    ).toEqual([])
  }
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

test('o dono publica um mapa; qualquer pessoa lê em desenho e em lista, com o significado de cada ligação', async ({
  browser,
  page: visitor,
}, info) => {
  const title = `DEMO mapa ${info.project.name} ${Date.now()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/mapas')
  await owner.getByLabel('Título').fill(title)
  await owner.getByRole('button', { name: 'Criar' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(title)

  await owner.getByRole('button', { name: 'Conceito', exact: true }).click()
  await owner.getByRole('button', { name: 'Conceito', exact: true }).click()
  await owner.getByLabel('Nome', { exact: true }).nth(0).fill('conceito central de demonstração')
  await owner.getByLabel('Nome', { exact: true }).nth(1).fill('conceito filho de demonstração')
  await owner.getByRole('button', { name: 'Ligação', exact: true }).click()
  await owner.getByLabel('Significa').fill('inclui')
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar' })).toBeVisible()
  await axe(owner)

  // Sem conta: mapa publicado é aberto, como a ficha.
  await visitor.goto('/mapas')
  await visitor.getByRole('link', { name: title }).click()
  await expect(visitor.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(visitor.locator('[data-node]')).toHaveCount(2)
  await axe(visitor)

  await visitor.getByRole('button', { name: 'Lista' }).click()
  await expect(visitor.getByText('inclui →')).toBeVisible()
  await visitor.getByRole('button', { name: 'Recolher conceito central de demonstração' }).click()
  await expect(visitor.getByText('conceito filho de demonstração')).toHaveCount(0)
  await visitor.getByLabel('Buscar conceito').fill('filho de demonstracao')
  await expect(visitor.getByText('1 encontrado')).toBeVisible()
  await expect(visitor.locator('mark', { hasText: 'conceito filho de demonstração' })).toBeVisible()
  await axe(visitor)
})

test('linha do tempo publicada sai em ordem, com fonte em cada evento', async ({
  browser,
  page: visitor,
}, info) => {
  const title = `DEMO linha ${info.project.name} ${Date.now()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/mapas')
  await owner.getByLabel('Tipo').selectOption('LINHA_DO_TEMPO')
  await owner.getByLabel('Título').fill(title)
  await owner.getByRole('button', { name: 'Criar' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(title)

  for (const [i, [year, name]] of [
    ['1990', 'evento posterior de demonstração'],
    ['1950', 'evento anterior de demonstração'],
  ].entries()) {
    await owner.getByRole('button', { name: 'Evento', exact: true }).click()
    await owner.getByLabel('Ano', { exact: true }).nth(i).fill(year)
    await owner
      .getByLabel('Título', { exact: true })
      .nth(i + 1)
      .fill(name)
    await owner.getByText('Fonte e página (0)').first().click()
    await owner.getByRole('button', { name: 'Fonte', exact: true }).nth(i).click()
    await owner
      .getByRole('combobox', { name: /^Fonte/ })
      .nth(i)
      .selectOption('z-anatomy-ta2')
  }
  await owner.getByRole('checkbox', { name: 'Marco' }).first().check()
  await owner.getByLabel('Assunto (opcional, para agrupar)').first().fill('assunto de demonstração')
  await axe(owner)
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar' })).toBeVisible()

  await visitor.goto('/mapas')
  await visitor.getByRole('link', { name: title }).click()
  const events = visitor.locator('ol li')
  await expect(events.nth(0)).toContainText('evento anterior de demonstração')
  await expect(events.nth(1)).toContainText('evento posterior de demonstração')
  await events.nth(0).getByText('evento anterior de demonstração').click()
  await showSources(visitor)
  await expect(events.nth(0).getByRole('link', { name: /item 1/ })).toBeVisible()
  await axe(visitor)
})

test('linha do tempo em semanas diz a partir de quando conta', async ({ browser, page: visitor }, info) => {
  const title = `DEMO fases ${info.project.name} ${Date.now()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/mapas')
  await owner.getByLabel('Tipo').selectOption('LINHA_DO_TEMPO')
  await owner.getByLabel('Título').fill(title)
  await owner.getByRole('button', { name: 'Criar' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(title)

  await owner.getByLabel('Conta em').selectOption('SEMANA')
  await owner.getByRole('button', { name: 'Evento', exact: true }).click()
  await owner.getByLabel('Semana', { exact: true }).fill('0')
  await owner.getByLabel('Até (opcional)').fill('2')
  await owner.getByLabel('Título', { exact: true }).nth(1).fill('fase de demonstração')
  await owner.getByText('Fonte e página (0)').click()
  await owner.getByRole('button', { name: 'Fonte', exact: true }).click()
  await owner.getByRole('combobox', { name: /^Fonte/ }).selectOption('z-anatomy-ta2')
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('alert')).toContainText('Diga a partir de quando a linha conta.')

  await owner.getByLabel('A partir de').fill('dia da cirurgia')
  await axe(owner)
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar' })).toBeVisible()

  await visitor.goto('/mapas')
  await visitor.getByRole('link', { name: title }).click()
  await expect(visitor.getByText('Conta em semanas, a partir de: dia da cirurgia.')).toBeVisible()
  await expect(visitor.locator('ol li').first()).toContainText('Semanas 0 a 2')
  await expect(visitor.getByLabel('De (semana)')).toBeVisible()
  await axe(visitor)
})

test('quem estuda não entra na edição de mapas', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  await page.goto('/admin/mapas')
  await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()
})
