// Desenha os ícones do app a partir de public/favicon.svg. Uso: node scripts/render-icones.mjs
import { mkdirSync, readFileSync } from 'node:fs'
import { chromium } from '@playwright/test'

const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
const folder = new URL('../public/icones/', import.meta.url)
mkdirSync(folder, { recursive: true })

const BACK = '#8e2d26'
const browser = await chromium.launch()
const page = await browser.newPage()

/** `cheio`: o Android e o iPhone cortam o ícone no formato deles, então o fundo vai até a borda e o desenho encolhe. */
async function draw(name, size, cheio) {
  await page.setViewportSize({ width: size, height: size })
  const side = cheio ? '80%' : '100%'
  await page.setContent(
    `<style>html,body{margin:0;height:100%;background:${cheio ? BACK : 'transparent'}}body{display:grid;place-items:center}` +
      `svg{width:${side};height:${side}}</style>${svg}`,
  )
  await page.screenshot({
    path: new URL(name, folder).pathname.replace(/^\/([A-Z]:)/, '$1'),
    omitBackground: !cheio,
  })
}

for (const size of [192, 512]) {
  await draw(`icone-${size}.png`, size, false)
  await draw(`recorte-${size}.png`, size, true)
}
await draw('apple-180.png', 180, true)
await browser.close()
