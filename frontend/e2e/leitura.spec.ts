import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { login } from './helpers'

/** PDF de duas páginas gerado aqui: a primeira com texto, a segunda sem nenhum (como página escaneada). */
function demoPdf(text: string): Buffer {
  const stream = `BT /F1 14 Tf 60 760 Td (${text}) Tj ET`
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 5 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 6 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 7 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Length 0 >>\nstream\n\nendstream',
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

async function axe(page: Page) {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' | ')}`)).toEqual([])
}

/** Seleciona uma palavra na camada de texto do pdf.js, como quem arrasta o mouse. */
async function select(page: Page, word: string) {
  await page.evaluate((w) => {
    const span = [...document.querySelectorAll('.textLayer span')].find((s) => s.textContent?.includes(w))
    const node = span?.firstChild as Text | null
    if (!node) throw new Error('palavra não está na camada de texto')
    const at = node.data.indexOf(w)
    const range = document.createRange()
    range.setStart(node, at)
    range.setEnd(node, at + w.length)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
  }, word)
}

/** O destaque desenhado cobre a palavra na camada de texto? */
async function covers(page: Page, word: string) {
  return page.evaluate((w) => {
    const mark = document.querySelector('[data-mark]')?.getBoundingClientRect()
    const span = [...document.querySelectorAll('.textLayer span')].find((s) => s.textContent?.includes(w))
    if (!mark || !span) return false
    const node = span.firstChild as Text
    const range = document.createRange()
    const at = node.data.indexOf(w)
    range.setStart(node, at)
    range.setEnd(node, at + w.length)
    const target = range.getBoundingClientRect()
    const overlap = Math.min(mark.right, target.right) - Math.max(mark.left, target.left)
    return overlap > target.width * 0.8 && Math.abs(mark.top - target.top) < target.height
  }, word)
}

test('o dono libera a leitura; o aluno destaca um trecho, que volta no lugar depois de recarregar e em tela estreita', async ({
  browser,
  page: student,
}, info) => {
  test.setTimeout(120_000)
  const id = `demo-leitura-${info.project.name}-${Date.now()}`
  const word = `exemplar${Date.now() % 100000}`

  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  await owner.goto('/admin/fontes')
  await owner.getByRole('button', { name: 'Nova fonte' }).click()
  await owner.getByLabel('Identificador').fill(id)
  await owner.getByLabel('Título').fill(`DEMO leitura ${id}`)
  await owner.getByRole('button', { name: 'Salvar fonte' }).click()
  const row = owner
    .getByRole('list', { name: 'Fontes cadastradas' })
    .getByRole('listitem')
    .filter({ hasText: `DEMO leitura ${id}` })
  await row.getByRole('button', { name: 'Editar e enviar PDF' }).click()
  await row.getByLabel('Enviar o PDF').setInputFiles({
    name: 'demo.pdf',
    mimeType: 'application/pdf',
    buffer: demoPdf(`DEMO texto ${word} da pagina`),
  })
  await row.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(row.getByRole('heading', { name: 'PDF guardado' })).toBeVisible()

  // Fechado: quem estuda não abre nem pelo endereço do arquivo.
  await login(student, 'aluno@exemplo.test')
  expect((await student.request.get(`/api/v1/library/${id}/file`)).status()).toBe(404)
  const visitor = await (await browser.newContext()).newPage()
  expect((await visitor.request.get(`/api/v1/library/${id}/file`)).status()).toBe(401)

  await row.getByLabel('Por que pode ser liberada').fill('Licença CC BY 4.0 do PDF de demonstração')
  await row.getByRole('button', { name: 'Liberar a leitura' }).click()
  await expect(row.getByRole('button', { name: 'Fechar a leitura' })).toBeVisible()

  await student.goto('/acervo')
  await student
    .getByRole('article')
    .filter({ hasText: `DEMO leitura ${id}` })
    .getByRole('link', { name: 'Ler no app' })
    .click()
  await expect(student.getByRole('heading', { level: 1 })).toHaveText(`DEMO leitura ${id}`)
  await expect(student.getByText('1 de 2 páginas são só imagem')).toBeVisible()
  await expect(student.locator('.textLayer span', { hasText: word })).toBeVisible()
  await axe(student)

  await select(student, word)
  await expect(student.getByText(`Destacar “${word}”:`)).toBeVisible()
  await student.getByRole('button', { name: 'Verde' }).click()
  await expect(student.getByRole('heading', { name: 'Suas marcações (1)' })).toBeVisible()
  await expect(student.locator('[data-mark]')).toHaveCount(1)
  expect(await covers(student, word)).toBe(true)

  await student.reload()
  await expect(student.locator('[data-mark]')).toHaveCount(1)
  expect(await covers(student, word)).toBe(true)
  await student.setViewportSize({ width: 420, height: 900 })
  await expect(student.locator('[data-mark]')).toHaveCount(1)
  await expect.poll(() => covers(student, word)).toBe(true)

  await student.getByRole('searchbox', { name: 'Buscar no texto' }).fill(word)
  await student.getByRole('button', { name: 'Buscar' }).click()
  await expect(student.getByText(/1 página é só imagem e ficou fora da busca/)).toBeVisible()
  await student.getByRole('button', { name: 'Próxima página' }).click()
  await expect(student.getByText('Esta página é só imagem')).toBeVisible()

  await student.goto('/acervo/marcacoes')
  await expect(student.getByRole('listitem').filter({ hasText: word })).toBeVisible()
  await axe(student)
})
