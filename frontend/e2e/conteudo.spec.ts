import { expect, test } from '@playwright/test'
import { findStructure, login, openFold } from './helpers'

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

test('o dono escreve, confere e publica, e a ficha aparece no laboratório', async ({ browser }, info) => {
  test.setTimeout(90_000)
  const marker = `DEMO origem ${Date.now()}`
  const owner = await browser.newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.getByRole('link', { name: 'Administração' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText('Conteúdo')

  // Cada projeto (computador, celular) mexe numa família de músculos diferente: rodam ao mesmo tempo.
  await owner
    .getByLabel('Nova ficha: buscar estrutura sem ficha')
    .fill(info.project.name === 'celular' ? 'iliocostal' : 'longissimus')
  const options = owner.getByRole('region', { name: 'Nova ficha' }).getByRole('button')
  const name = ((await options.first().textContent()) ?? '')
    .replace('sem nome em português citado', '')
    .trim()
  // A lista muda quando outro teste cria ficha ao mesmo tempo: clica pelo nome, não pela posição.
  await options.filter({ hasText: name }).first().click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(name)

  // Publicar sem salvar: o texto digitado vai junto, e falta a fonte.
  await owner.getByLabel('Origem').fill(marker)
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('alert')).toContainText('Falta fonte e página em: origem')
  await expect(owner.getByRole('button', { name: 'Salvo' })).toBeVisible()

  await owner.getByRole('button', { name: 'Fonte para origem' }).click()
  // A primeira fonte da lista pode ser a de outro teste, com PDF de uma página só.
  await owner.getByRole('combobox', { name: /^Fonte/ }).selectOption('z-anatomy-ta2')
  await owner.getByLabel('Página', { exact: true }).fill('3')
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByRole('heading', { name: 'No ar: versão 1' })).toBeVisible()

  const student = await browser.newPage()
  // Endereço de antes do laboratório novo: quem guardou o link continua chegando.
  await student.goto('/laboratorio?camadas=skeleton,muscles')
  await findStructure(student, name)
  const ficha = student.getByRole('region', { name: 'Ficha' })
  await expect(ficha).toContainText(marker)
  await expect(await openFold(student, 'Fontes')).toContainText('item 3')

  await owner.getByRole('button', { name: 'Tirar do ar' }).click()
  await expect(owner.getByRole('button', { name: 'Tirar do ar' })).toHaveCount(0)
  await student.reload()
  await expect(student.getByText('Ainda não há ficha publicada desta estrutura.')).toBeVisible({
    timeout: 15_000,
  })
})

test('envio de PDF guarda o arquivo e recusa o que não é PDF', async ({ page }) => {
  const id = `demo-${Date.now()}`
  await login(page, 'admin@exemplo.test')
  await page.goto('/admin/fontes')
  await page.getByRole('button', { name: 'Nova fonte' }).click()
  await page.getByLabel('Identificador').fill(id)
  await page.getByLabel('Título').fill(`DEMO ${id}`)
  await page.getByRole('button', { name: 'Salvar fonte' }).click()

  const row = page
    .getByRole('list', { name: 'Fontes cadastradas' })
    .getByRole('listitem')
    .filter({ hasText: `DEMO ${id}` })
  await expect(row).toContainText('PDF não enviado')
  await row.getByRole('button', { name: 'Editar e enviar PDF' }).click()
  await row
    .getByLabel('Enviar o PDF')
    .setInputFiles({ name: 'aula.pdf', mimeType: 'application/pdf', buffer: demoPdf(`DEMO texto ${id}`) })
  await row.getByRole('button', { name: 'Enviar', exact: true }).click()
  // Ler e cifrar o PDF passa de 5 s quando a máquina está ocupada.
  await expect(row.getByRole('heading', { name: 'PDF guardado' })).toBeVisible({ timeout: 20_000 })
  await expect(row).toContainText('PDF no servidor')

  await row
    .getByLabel('Enviar versão nova do PDF')
    .setInputFiles({ name: 'falso.pdf', mimeType: 'application/pdf', buffer: Buffer.from('não sou pdf') })
  await row.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(row.getByRole('alert').first()).toHaveText('O arquivo não é um PDF válido.')
})

test('quem estuda não entra na administração de conteúdo', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  await expect(page.getByRole('link', { name: 'Administração' })).toHaveCount(0)
  await page.goto('/admin/conteudo')
  await expect(page.getByText('Sua conta não tem acesso a esta área.')).toBeVisible()
})

test('fonte sem licença aparece na lista das que não servem, e apagar pede confirmação', async ({ page }) => {
  const id = `demo-fechada-${Date.now()}`
  await login(page, 'admin@exemplo.test')
  await page.goto('/admin/fontes')
  await page.getByRole('button', { name: 'Nova fonte' }).click()
  await page.getByLabel('Identificador').fill(id)
  await page.getByLabel('Título').fill(`DEMO ${id}`)
  await page.getByRole('button', { name: 'Salvar fonte' }).click()

  const closed = page.getByRole('region', { name: 'Fontes que não servem' })
  await expect(closed.getByRole('listitem').filter({ hasText: `DEMO ${id}` })).toBeVisible()
  await expect(closed.getByRole('listitem').filter({ hasText: 'Z-Anatomy' })).toHaveCount(0)
  await closed.getByRole('button', { name: /^Apagar \d+ fontes? sem uso$/ }).click()
  await expect(closed.getByText('O banco é copiado antes.')).toBeVisible()
  // Apagar de verdade levaria as fontes dos outros testes que rodam ao mesmo tempo: isso é do teste do backend.
  await closed.getByRole('button', { name: 'Cancelar' }).click()
  await expect(closed.getByRole('button', { name: 'Apagar agora' })).toHaveCount(0)
})
