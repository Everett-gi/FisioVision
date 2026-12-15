import { expect, type Page } from '@playwright/test'

export const DEV_PASSWORD = 'estudar-anatomia-2026'

export async function login(page: Page, email: string, password = DEV_PASSWORD) {
  await page.goto('/entrar')
  await page.getByLabel('E-mail').fill(email)
  await page.getByLabel('Senha', { exact: true }).fill(password)
  await page.getByRole('button', { name: 'Entrar', exact: true }).click()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Que parte do corpo você vai estudar?')
}
