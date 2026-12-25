import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { givePaidPlan, login, showSources } from './helpers'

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

test('cartão nasce da ficha publicada, o dono confere e o aluno estuda até o laboratório', async ({
  browser,
  page: student,
}, info) => {
  test.setTimeout(120_000)
  // Computador e celular rodam juntos: cada um usa um campo, e a fila de um não esbarra na do outro.
  const mobile = info.project.name === 'celular'
  const field = mobile ? 'Inserção' : 'Origem'
  const tipo = mobile ? 'INSERCAO' : 'ORIGEM'
  const marker = `DEMO ${field.toLowerCase()} ${Date.now()}`

  // O dono em outro contexto (outra sessão); o aluno é a página do projeto, com a tela de computador ou celular.
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/conteudo')
  // "muscle" acha mais de cem músculos pelo nome em inglês; computador pega o primeiro livre, celular o último.
  await owner.getByLabel('Nova ficha: buscar estrutura sem ficha').fill('muscle')
  const options = owner.getByRole('region', { name: 'Nova ficha' }).getByRole('button')
  const picked = mobile ? options.last() : options.first()
  const name = ((await picked.textContent()) ?? '').replace('sem nome em português citado', '').trim()
  // A lista muda quando outro teste cria ficha: clica pelo nome, não pela posição.
  await options.filter({ hasText: name }).first().click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(name)
  await owner.getByLabel(field, { exact: true }).fill(marker)
  await owner.getByRole('button', { name: `Fonte para ${field.toLowerCase()}` }).click()
  // A primeira fonte da lista pode ser a de outro teste, com PDF de uma página só.
  await owner.getByRole('combobox', { name: /^Fonte/ }).selectOption('z-anatomy-ta2')
  await owner.getByLabel('Página', { exact: true }).fill('3')
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar: versão 1' })).toBeVisible()

  // Publicar a ficha criou o cartão em rascunho. Ele só vai ao ar quando o dono marca e publica.
  await owner.goto('/admin/cartoes')
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText('Cartões')
  const row = owner.getByRole('listitem').filter({ hasText: marker })
  await row.getByRole('checkbox').check()
  await owner.getByRole('button', { name: /^Conferi, publicar/ }).click()
  await expect(owner.getByText('1 cartão publicado.')).toBeVisible()
  await axe(owner)

  // Limite alto de novos é do plano pago; no grátis são 20 por dia (ADR-0014).
  await givePaidPlan(owner, 'aluno@exemplo.test')

  await login(student, 'aluno@exemplo.test')
  await student.goto(`/estudar?tipo=${tipo}`)
  await expect(student.getByRole('heading', { name: 'Hoje' })).toBeVisible()
  await axe(student)
  // Folga no limite de novos: o banco local guarda cartões de execuções anteriores.
  await student.getByText('Limites por dia').click()
  await student.getByLabel('Cartões novos por dia').fill('200')
  // O outro projeto usa a mesma conta e pode já ter salvo 200: aí o botão fica desligado.
  const save = student.getByRole('button', { name: 'Salvar limites' })
  if (await save.isEnabled()) {
    await save.click()
    await expect(student.getByRole('button', { name: 'Salvo' })).toBeVisible()
  }

  await student.getByRole('link', { name: 'Começar' }).click()
  for (let i = 0; i < 80; i++) {
    await student.getByRole('button', { name: 'Mostrar resposta' }).click()
    if (await student.getByText(marker).isVisible()) break
    // Cartão de outra execução: tira da frente.
    await student.getByRole('button', { name: /^Fácil/ }).click()
  }
  await expect(student.getByRole('heading', { level: 1 })).toHaveText(name)
  await expect(student.getByText(marker)).toBeVisible()
  await showSources(student)
  await expect(student.getByRole('list', { name: 'Fonte' })).toContainText('item 3')
  await axe(student)

  await student.getByRole('link', { name: 'Ver no laboratório 3D' }).click()
  await expect(student).toHaveURL(/\/laboratorio\?estrutura=/)
  await expect(student.getByRole('region', { name: 'Ficha' })).toContainText(marker)

  await student.goBack()
  await student.getByRole('button', { name: 'Mostrar resposta' }).click()
  await student.getByRole('button', { name: /^Bom/ }).click()
  await expect(student.getByText(/· 1 respondido/)).toBeVisible()

  await student.goto('/estudar/progresso')
  await expect(student.getByRole('heading', { name: 'Sessões recentes' })).toBeVisible()
  await axe(student)
})

test('visitante é convidado a entrar para estudar', async ({ page }) => {
  await page.goto('/estudar')
  await expect(page.getByRole('heading', { name: 'Entre para estudar' })).toBeVisible()
})

test('quem estuda não entra na conferência de cartões', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  await page.goto('/admin/cartoes')
  await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()
})
