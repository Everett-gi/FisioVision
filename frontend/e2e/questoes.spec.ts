import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { login, showSources } from './helpers'

// Em ordem: a prática do segundo teste usa a questão publicada no primeiro.
test.describe.configure({ mode: 'serial' })

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  )
  expect(overflow).toBeLessThanOrEqual(0)
}

test('o dono escreve a questão e monta o simulado; o aluno faz a prova e vê a correção com a fonte', async ({
  browser,
  page: student,
}, info) => {
  test.setTimeout(120_000)
  const marker = `DEMO ${info.project.name} ${Date.now()}`

  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/questoes')
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText('Questões')
  await owner.getByLabel('Tipo da questão nova').selectOption('ESCOLHA_UNICA')
  await owner.getByRole('button', { name: 'Escrever questão' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText('Editar questão')
  await owner.getByLabel('Enunciado').fill(`Enunciado ${marker}`)
  for (let i = 0; i < 3; i++) await owner.getByRole('button', { name: 'Alternativa', exact: true }).click()
  await owner.getByLabel('Alternativa A', { exact: true }).fill(`certa ${marker}`)
  await owner.getByLabel('Alternativa B', { exact: true }).fill(`errada um ${marker}`)
  await owner.getByLabel('Alternativa C', { exact: true }).fill(`errada dois ${marker}`)
  await owner.getByRole('radio', { name: 'Certa' }).first().check()
  await owner.getByLabel('Explicação da alternativa B (opcional)').fill('explicação de demonstração')
  await owner.getByRole('button', { name: 'Fonte', exact: true }).click()
  // A primeira fonte da lista pode ser a de outro teste, com PDF de uma página só.
  await owner.getByRole('combobox', { name: /^Fonte/ }).selectOption('z-anatomy-ta2')
  await owner.getByLabel('Página', { exact: true }).fill('3')
  await axe(owner)
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar: versão 1' })).toBeVisible()

  await owner.goto('/admin/simulados')
  await owner.getByLabel('Título do simulado novo').fill(`Simulado ${marker}`)
  await owner.getByRole('button', { name: 'Criar simulado' }).click()
  await owner.getByLabel('Tempo em minutos (vazio: sem tempo)').fill('10')
  await owner.getByLabel('Buscar pelo enunciado').fill(marker)
  await owner.getByRole('button', { name: 'Pôr no simulado' }).click()
  await owner.getByRole('button', { name: 'Publicar simulado' }).click()
  await expect(owner.getByText('Simulado no ar.')).toBeVisible()
  await axe(owner)

  await login(student, 'aluno@exemplo.test')
  await student.goto('/questoes')
  await expect(student.getByRole('heading', { level: 1 })).toHaveText('Questões')
  await axe(student)
  const card = student
    .getByRole('listitem')
    .filter({ has: student.getByRole('heading', { name: `Simulado ${marker}` }) })
  await card.getByRole('button', { name: 'Começar simulado' }).click()

  await expect(student.getByRole('heading', { level: 2, name: `Enunciado ${marker}` })).toBeVisible()
  await expect(student.getByRole('timer')).toBeVisible()
  await expect(student.getByRole('heading', { level: 1 })).toHaveText(`Simulado ${marker}`)
  await expect(student).toHaveTitle(`Simulado ${marker} · fisionation`)
  await axe(student)
  await student.getByRole('radio', { name: `certa ${marker}` }).check()
  await student.getByRole('button', { name: 'Salvar', exact: true }).click()
  await expect(student.getByRole('button', { name: 'Salva', exact: true })).toBeVisible()

  // Sair e voltar: a prova continua com a resposta marcada.
  await student.goto('/questoes')
  await student
    .getByRole('region', { name: 'Em andamento' })
    .getByRole('listitem')
    .filter({ hasText: `Simulado ${marker}` })
    .getByRole('link', { name: 'Continuar' })
    .click()
  await expect(student.getByRole('radio', { name: `certa ${marker}` })).toBeChecked()

  await student.getByRole('button', { name: 'Finalizar e ver a correção' }).click()
  await student.getByRole('button', { name: 'Finalizar agora' }).click()
  await expect(student.getByRole('heading', { level: 1 })).toHaveText('1 de 1 (100%)')
  await expect(student.getByText('explicação de demonstração')).toBeVisible()
  await showSources(student)
  await expect(student.getByRole('list', { name: 'Fonte' })).toContainText('item 3')
  await axe(student)
})

test('prática em modo estudo corrige na hora', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  // O outro teste pode estar publicando agora; recarrega até haver questão.
  await expect(async () => {
    await page.goto('/questoes?tipo=ESCOLHA_UNICA')
    await expect(page.getByText(/quest(ão|ões) disponíve/)).toBeVisible({ timeout: 2000 })
  }).toPass({ timeout: 20_000 })
  await page.getByLabel('Quantas questões').fill('1')
  await page.getByRole('button', { name: 'Começar', exact: true }).click()
  await expect(page.getByText('Questão 1 de 1')).toBeVisible()
  await page.getByRole('radio').first().check()
  await page.getByRole('button', { name: 'Conferir' }).click()
  await expect(page.getByRole('heading', { level: 3, name: /Certo|Errado/ })).toBeVisible()
  await showSources(page)
  await expect(page.getByRole('list', { name: 'Fonte' })).toBeVisible()
  await axe(page)
  await page.getByRole('button', { name: 'Finalizar a prática' }).click()
  await page.getByRole('button', { name: 'Finalizar agora' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/de 1 \(/)
})

test('visitante é convidado a entrar, e quem estuda não entra no banco de questões', async ({ page }) => {
  await page.goto('/questoes')
  await expect(page.getByRole('heading', { name: 'Entre para estudar' })).toBeVisible()
  await login(page, 'aluno@exemplo.test')
  await page.goto('/admin/questoes')
  await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()
})
