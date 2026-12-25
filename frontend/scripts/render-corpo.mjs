// Gera as quatro imagens do corpo usadas no início e nas páginas de região.
// Uso: com o backend no ar, `node scripts/render-corpo.mjs`. API_URL muda o endereço dele (padrão: localhost:8080).
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'
import { createServer } from 'vite'

const site = await createServer({ server: { port: 5199 }, logLevel: 'error' })
await site.listen()
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const page = await browser.newPage()
page.on('pageerror', (error) => console.error(error))
await page.goto('http://localhost:5199/scripts/corpo.html')
await page.waitForFunction('window.done', undefined, { timeout: 100_000 })
const { width, height, files, spots } = await page.evaluate('window.images')
for (const [region, data] of Object.entries(files)) {
  const bytes = Buffer.from(data.split(',')[1], 'base64')
  await writeFile(new URL(`../public/corpo/${region}.webp`, import.meta.url), bytes)
  console.log(
    `${region}.webp ${width}x${height} ${Math.round(bytes.length / 1024)} KB`,
    JSON.stringify(spots[region]),
  )
}
await browser.close()
await site.close()
