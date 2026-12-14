// Gera as quatro imagens do esqueleto usadas no início e nas páginas de região.
// Uso: com backend (8080) e `npm run dev` (5173) no ar, rode `node scripts/render-corpo.mjs`.
import { writeFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const browser = await chromium.launch()
const page = await browser.newPage()
page.on('pageerror', (error) => console.error(error))
await page.goto('http://localhost:5173/scripts/corpo.html')
await page.waitForFunction('window.done', undefined, { timeout: 60_000 })
const { width, height, files } = await page.evaluate('window.images')
for (const [region, data] of Object.entries(files)) {
  const bytes = Buffer.from(data.split(',')[1], 'base64')
  await writeFile(new URL(`../public/corpo/${region}.webp`, import.meta.url), bytes)
  console.log(`${region}.webp ${width}x${height} ${Math.round(bytes.length / 1024)} KB`)
}
await browser.close()
