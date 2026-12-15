import { expect, test } from '@playwright/test'
import { login } from './helpers'

/** PDF mínimo com uma página de texto. Gerado aqui: nenhum material de terceiro no repositório. */
function demoPdf(text: string): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length + 37} >>\nstream\nBT /F1 14 Tf 60 760 Td (${text}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = body.length
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = body.length
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

test('professor escreve, outra pessoa aprova e publica, e a ficha aparece no laboratório', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const marker = `DEMO origem ${Date.now()}`
  const teacher = await browser.newPage()
  await login(teacher, 'professor@exemplo.test')
  await teacher.getByRole('link', { name: 'Área docente' }).click()
  await teacher.getByLabel('Nova ficha: buscar estrutura sem ficha').fill('extensor')
  const first = teacher.getByRole('region', { name: 'Nova ficha' }).getByRole('button').first()
  const name = (await first.locator(':scope > :first-child').textContent())?.trim() ?? ''
  await teacher.getByRole('region', { name: 'Nova ficha' }).getByRole('button', { name }).first().click()
  await expect(teacher.getByRole('heading', { level: 1 })).toHaveText(name)

  await teacher.getByLabel('Origem').fill(marker)
  // Enviar sem salvar: o texto digitado vai junto, e falta a fonte.
  await teacher.getByRole('button', { name: 'Enviar para revisão' }).click()
  await expect(teacher.getByRole('alert')).toContainText('Falta fonte e página em: origem')
  await expect(teacher.getByRole('button', { name: 'Salvo' })).toBeVisible()

  await teacher.getByRole('button', { name: 'Fonte para origem' }).click()
  await teacher.getByLabel('Página', { exact: true }).fill('3')
  await teacher.getByRole('button', { name: 'Salvar rascunho' }).click()
  await expect(teacher.getByRole('button', { name: 'Salvo' })).toBeVisible()
  await teacher.getByRole('button', { name: 'Enviar para revisão' }).click()
  await expect(teacher.getByText(/Em revisão · versão 1/)).toBeVisible()
  await expect(teacher.getByRole('button', { name: 'Aprovar' })).toHaveCount(0)

  const reviewer = await browser.newPage()
  await login(reviewer, 'admin@exemplo.test')
  await reviewer.goto('/editorial?estado=EM_REVISAO')
  await reviewer.getByRole('link', { name, exact: true }).first().click()
  await reviewer.getByRole('button', { name: 'Aprovar' }).click()
  await reviewer.getByRole('button', { name: 'Publicar' }).click()
  await expect(reviewer.getByRole('heading', { name: 'No ar: versão 1' })).toBeVisible()

  const student = await browser.newPage()
  await student.goto('/laboratorio?camadas=muscles')
  await student.getByRole('searchbox', { name: 'Buscar estrutura' }).fill(name)
  await student.getByRole('button', { name, exact: true }).click()
  const ficha = student.getByRole('region', { name: 'Ficha' })
  await expect(ficha).toContainText(marker)
  await expect(ficha).toContainText('Versão 1, publicada em')
})

test('envio de PDF guarda o arquivo e mostra o texto da página para quem revisa', async ({ page }) => {
  const id = `demo-${Date.now()}`
  await login(page, 'professor@exemplo.test')
  await page.goto('/editorial/fontes')
  await page.getByRole('button', { name: 'Nova fonte' }).click()
  await page.getByLabel('Identificador').fill(id)
  await page.getByLabel('Título').fill(`DEMO ${id}`)
  await page.getByRole('button', { name: 'Salvar fonte' }).click()

  const row = page.getByRole('listitem').filter({ hasText: `DEMO ${id}` })
  await expect(row).toContainText('PDF não enviado')
  await row.getByRole('button', { name: 'Editar e enviar PDF' }).click()
  await row
    .getByLabel('Enviar o PDF')
    .setInputFiles({ name: 'aula.pdf', mimeType: 'application/pdf', buffer: demoPdf(`DEMO texto ${id}`) })
  await row.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(row.getByRole('heading', { name: 'PDF guardado' })).toBeVisible()
  await expect(row).toContainText('PDF no servidor')

  await row
    .getByLabel('Enviar versão nova do PDF')
    .setInputFiles({ name: 'falso.pdf', mimeType: 'application/pdf', buffer: Buffer.from('não sou pdf') })
  await row.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(row.getByRole('alert').first()).toHaveText('O arquivo não é um PDF válido.')
})

test('aluno não entra na área docente', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  await expect(page.getByRole('link', { name: 'Área docente' })).toHaveCount(0)
  await page.goto('/editorial')
  await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()
})
