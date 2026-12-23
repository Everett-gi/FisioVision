import AxeBuilder from '@axe-core/playwright'
import { expect, type Page, test } from '@playwright/test'
import { login } from './helpers'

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

/** Grava 2 s de um canvas colorido no próprio navegador: um WebM de verdade, sem material de terceiros. */
async function recordWebm(page: Page): Promise<Buffer> {
  const bytes = await page.evaluate(async () => {
    const canvas = document.createElement('canvas')
    canvas.width = 160
    canvas.height = 120
    const context = canvas.getContext('2d')
    const recorder = new MediaRecorder(canvas.captureStream(15), { mimeType: 'video/webm' })
    const chunks: Blob[] = []
    recorder.ondataavailable = (e) => chunks.push(e.data)
    let frame = 0
    const paint = setInterval(() => {
      if (context) {
        frame += 20
        context.fillStyle = `hsl(${frame % 360} 80% 50%)`
        context.fillRect(0, 0, 160, 120)
      }
    }, 60)
    recorder.start(250)
    await new Promise((r) => setTimeout(r, 2000))
    const stopped = new Promise((r) => {
      recorder.onstop = r
    })
    recorder.stop()
    await stopped
    clearInterval(paint)
    return Array.from(new Uint8Array(await new Blob(chunks, { type: 'video/webm' }).arrayBuffer()))
  })
  return Buffer.from(bytes)
}

test('o dono publica o vídeo com legenda e capítulo; o aluno vê a transcrição e anota', async ({
  browser,
  browserName,
  page: student,
}, info) => {
  test.skip(
    browserName === 'webkit',
    'O WebKit dos testes não tem MediaRecorder, que grava o vídeo de mentira.',
  )
  test.setTimeout(120_000)
  const title = `DEMO vídeo ${info.project.name} ${Date.now()}`
  const owner = await (await browser.newContext()).newPage()
  await login(owner, 'admin@exemplo.test')
  const webm = await recordWebm(owner)

  await owner.goto('/admin/videos')
  await owner.getByLabel('Título do vídeo novo').fill(title)
  await owner.getByRole('button', { name: 'Criar vídeo' }).click()
  await expect(owner.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(owner.getByText('Envie o arquivo do vídeo.')).toBeVisible()

  await owner
    .getByLabel('Enviar o arquivo do vídeo')
    .setInputFiles({ name: 'demo.webm', mimeType: 'video/webm', buffer: webm })
  await owner.getByRole('button', { name: 'Enviar', exact: true }).click()
  await expect(owner.getByRole('heading', { name: 'Prévia' })).toBeVisible()
  await owner
    .getByLabel('Ou cole o WebVTT')
    .fill('WEBVTT\n\n00:00:00.000 --> 00:00:01.500\nFala de demonstração do vídeo\n')
  await owner.getByRole('button', { name: 'Salvar legenda' }).click()
  await expect(owner.getByRole('button', { name: 'Tirar a legenda Português' })).toBeVisible()

  await owner.getByRole('textbox', { name: 'Origem' }).fill('Gravado no teste automático')
  await owner.getByLabel('Licença ou autorização').fill('Material de demonstração, uso no app')
  await owner.getByRole('button', { name: 'Capítulo', exact: true }).click()
  await owner.getByLabel('Tempo do capítulo 1').fill('0:01')
  await owner.getByLabel('Título do capítulo 1').fill('Segunda metade')
  await owner.getByRole('button', { name: 'Conferi, publicar' }).click()
  await expect(owner.getByText('Vídeo no ar.')).toBeVisible()
  await axe(owner)

  await login(student, 'aluno@exemplo.test')
  await student.goto('/videos')
  await expect(student.getByRole('heading', { level: 1 })).toHaveText('Vídeos')
  await axe(student)
  await student.getByRole('link', { name: title }).click()
  await expect(student.getByRole('heading', { level: 1 })).toHaveText(title)
  await expect(student.locator('video track[kind="captions"]')).toHaveAttribute('srclang', 'pt-BR')
  await expect(student.getByRole('button', { name: /0:00 Fala de demonstração/ })).toBeVisible()
  await expect(student.getByRole('button', { name: /0:01 Segunda metade/ })).toBeVisible()
  await expect(student.getByText('Material de demonstração, uso no app')).toBeVisible()

  await student.getByLabel('Buscar na transcrição').fill('demonstracao')
  await expect(student.getByText('1 trecho.')).toBeVisible()

  await student.getByLabel(/Nota em/).fill('nota de demonstração')
  await student.getByRole('button', { name: 'Anotar' }).click()
  await expect(student.getByRole('heading', { name: 'Suas notas (1)' })).toBeVisible()
  await student.getByRole('button', { name: 'Marcar como favorito' }).click()
  await expect(student.getByRole('button', { name: 'Favorito' })).toHaveAttribute('aria-pressed', 'true')
  await axe(student)
})

test('vídeo em rascunho não abre para quem estuda', async ({ page }) => {
  await login(page, 'aluno@exemplo.test')
  await page.goto('/videos/nao-existe')
  await expect(page.getByRole('heading', { name: 'Vídeo não encontrado' })).toBeVisible()
  expect((await page.request.get('/api/v1/videos/nao-existe/file')).status()).toBe(404)
})
