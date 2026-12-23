import { readdir, readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { login } from './helpers'

// O backend dos testes grava os e-mails aqui em vez de enviar (playwright.config.ts).
const OUTBOX = process.env.E2E_DATA
  ? pathToFileURL(`${process.env.E2E_DATA}/correio/`)
  : new URL('../../data/e2e/correio/', import.meta.url)

async function linkFor(email: string): Promise<string> {
  for (let attempt = 0; attempt < 40; attempt++) {
    const files = (await readdir(OUTBOX).catch(() => [])).sort().reverse()
    for (const file of files) {
      const text = await readFile(new URL(file, OUTBOX), 'utf8')
      if (text.startsWith(`Para: ${email}\n`)) return /(\/[a-z-]+#[A-Za-z0-9_-]+)/.exec(text)?.[1] ?? ''
    }
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  throw new Error(`Nenhum e-mail para ${email}`)
}

const newEmail = () => `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemplo.test`

/** Conta nova pela tela, com o link do e-mail. Cada teste mexe só na própria. */
async function createAccount(page: Page, email: string, password: string, name = 'Bruna Teste') {
  await page.goto('/cadastrar')
  await page.getByLabel('Nome').fill(name)
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByLabel('Li o aviso de privacidade').check()
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible()
  await page.goto(await linkFor(email))
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Ativar e entrar' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Que parte do corpo você vai estudar?')
}

test('primeira visita: um só código de segurança, e a página lê o que o navegador guarda', async ({
  page,
  context,
}) => {
  const COOKIE = '__Host-XSRF-TOKEN'
  const codes: Promise<string | null>[] = []
  page.on('response', (response) => codes.push(response.headerValue('set-cookie').catch(() => null)))
  await page.goto('/entrar', { waitUntil: 'networkidle' })
  await expect(page.getByLabel('E-mail')).toBeVisible()

  expect((await Promise.all(codes)).filter((value) => value?.includes(COOKIE))).toHaveLength(1)
  const kept = (await context.cookies()).find(({ name }) => name === COOKIE)?.value
  expect(await page.evaluate(() => document.cookie)).toContain(`${COOKIE}=${kept}`)
})

test('entrar antes de a primeira resposta chegar não é recusado', async ({ page }) => {
  // Internet lenta e senha preenchida pelo celular: a pessoa toca em Entrar sem o código de segurança ter vindo.
  let release = () => {}
  const held = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/v1/**', async (route) => {
    if (route.request().method() === 'GET') await held
    await route.continue()
  })
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill('aluno@exemplo.test')
  await page.getByLabel('Senha', { exact: true }).fill('estudar-anatomia-2026')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await page.waitForTimeout(500)
  release()
  await expect(page.getByRole('link', { name: 'Aluno' })).toBeVisible()
})

test('cadastro, confirmação por e-mail, conta e saída', async ({ page }) => {
  const email = newEmail()
  const password = 'frase longa só minha'
  await page.goto('/cadastrar')
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByText('Diga como quer ser chamado.')).toBeVisible()

  await page.getByLabel('Nome').fill('Bruna Teste')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByLabel('Li o aviso de privacidade').check()
  await page.getByRole('button', { name: 'Criar conta' }).click()
  await expect(page.getByRole('heading', { name: 'Confira seu e-mail' })).toBeVisible()

  await page.goto(await linkFor(email))
  await expect(page).toHaveURL(/\/confirmar-email$/)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Ativar e entrar' }).click()

  await page.getByRole('link', { name: 'Bruna' }).click()
  await expect(page.getByRole('heading', { name: 'Minha conta' })).toBeVisible()
  await expect(page.getByText(/(Chrome|Firefox|Safari) no .* este aparelho/)).toBeVisible()

  await page.getByLabel('Sua senha atual').last().fill(password)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Baixar meus dados' }).click()
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(data.conta.email).toBe(email)

  await page.getByRole('button', { name: 'Sair' }).click()
  await expect(page.getByRole('link', { name: 'Entrar' })).toBeVisible()
  await page.goto('/conta')
  await expect(page.getByRole('link', { name: 'Entre' })).toBeVisible()
})

test('senha errada não entra e explica', async ({ page }) => {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill('aluno@exemplo.test')
  await page.getByLabel('Senha', { exact: true }).fill('nao-e-esta-senha')
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveText('E-mail ou senha incorretos.')
})

test('administração troca papel e o aluno não entra nela', async ({ browser }) => {
  const target = newEmail()
  const student = await browser.newPage()
  await createAccount(student, target, 'frase longa de quem estuda', 'Caio Teste')
  await expect(student.getByRole('link', { name: 'Administração' })).toHaveCount(0)
  await student.goto('/admin')
  await expect(student.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()

  const admin = await browser.newPage()
  await login(admin, 'admin@exemplo.test')
  await admin.goto('/admin')
  await admin.getByLabel('Buscar por nome ou e-mail').fill(target)
  const row = admin.getByRole('listitem').filter({ hasText: target })
  await row.getByLabel('Admin', { exact: true }).check()
  await expect(row.getByLabel('Admin', { exact: true })).toBeChecked()
  await admin.reload()
  await admin.getByLabel('Buscar por nome ou e-mail').fill(target)
  await expect(row.getByLabel('Admin', { exact: true })).toBeChecked()
  await row.getByLabel('Admin', { exact: true }).uncheck()
  await expect(row.getByLabel('Admin', { exact: true })).not.toBeChecked()
  await admin.reload()
  await expect(admin.getByText('Papéis alterados').first()).toBeVisible()
})

for (const [name, path, who] of [
  ['entrar', '/entrar', null],
  ['cadastrar', '/cadastrar', null],
  ['privacidade', '/privacidade', null],
  ['conta', '/conta', 'aluno@exemplo.test'],
  ['administração', '/admin', 'admin@exemplo.test'],
] as const) {
  test(`${name} passa no axe nos dois temas`, async ({ page }) => {
    if (who) await login(page, who)
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
      await page.goto(path)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      await expect(page.getByRole('status')).toHaveCount(0)
      const { violations } = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
        .analyze()
      expect(
        violations.map((v) => `${colorScheme} ${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`),
      ).toEqual([])
    }
  })
}
