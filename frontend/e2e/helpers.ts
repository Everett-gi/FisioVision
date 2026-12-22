import { expect, type Page } from '@playwright/test'

export const DEV_PASSWORD = 'estudar-anatomia-2026'

export async function login(page: Page, email: string, password = DEV_PASSWORD) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Que parte do corpo você vai estudar?')
}

/** O dono dá o plano pago por 30 dias, pela API da administração (ADR-0014). A tela ainda não existe. */
export async function givePaidPlan(owner: Page, email: string) {
  const status = await owner.evaluate(async (email) => {
    const token = decodeURIComponent(/__Host-XSRF-TOKEN=([^;]+)/.exec(document.cookie)?.[1] ?? '')
    const page = await (await fetch(`/api/v1/admin/users?search=${encodeURIComponent(email)}`)).json()
    const user = page.users.find((u: { email: string }) => u.email === email)
    const paidUntil = new Date(Date.now() + 30 * 86_400_000).toISOString()
    const response = await fetch(`/api/v1/admin/users/${user.id}/plan`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json', 'X-XSRF-TOKEN': token },
      body: JSON.stringify({ plan: 'PAGO', paidUntil }),
    })
    return response.status
  }, email)
  expect(status).toBe(204)
}

/** Busca do laboratório, pelo teclado, como quem não usa o mouse. */
export async function findStructure(page: Page, name: string) {
  await page.getByRole('button', { name: 'Buscar estrutura' }).press('Enter')
  const field = page.getByRole('combobox', { name: 'Buscar estrutura' })
  await expect(field).toBeFocused()
  await field.fill(name)
  const found = page.getByRole('listbox', { name: 'Estruturas encontradas' })
  await expect(found.getByRole('option').first()).toContainText(name)
  await field.press('Enter')
  await expect(field).toHaveCount(0)
}
