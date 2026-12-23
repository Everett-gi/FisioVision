import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'
import base from '../playwright.config'

// Os mesmos testes no Firefox e no WebKit, o motor do Safari. Vai por HTTPS, como o site de verdade.
const SITE = 'https://localhost:4174'
const root = fileURLToPath(new URL('..', import.meta.url))

const folder = fileURLToPath(new URL('certificado', import.meta.url))
if (!existsSync(`${folder}/certificado.pem`)) {
  mkdirSync(folder, { recursive: true })
  const names = ['-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost']
  const files = ['-keyout', `${folder}/chave.pem`, '-out', `${folder}/certificado.pem`]
  execFileSync('openssl', [
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '30',
    ...names,
    ...files,
  ])
}

const [api, site] = base.webServer as NonNullable<Extract<typeof base.webServer, unknown[]>>
if (!api || !site) throw new Error('playwright.config.ts mudou: faltam os dois servidores')

// Sem placa de vídeo, como no CI, o Firefox só aceita o WebGL desenhado pelo processador com isto e com janela.
const firefox = {
  ...devices['Desktop Firefox'],
  launchOptions: { firefoxUserPrefs: { 'webgl.force-enabled': true } },
}

export default defineConfig({
  ...base,
  testDir: '.',
  use: { ...base.use, baseURL: SITE, ignoreHTTPSErrors: true },
  projects: [
    { name: 'firefox', use: firefox },
    // O Firefox não imita celular: vai a tela estreita, com toque.
    {
      name: 'firefox-estreito',
      use: { ...firefox, viewport: { width: 412, height: 839 }, hasTouch: true },
    },
    { name: 'safari', use: { ...devices['Desktop Safari'] } },
    { name: 'iphone', use: { ...devices['iPhone 15'] } },
  ],
  webServer: [
    { ...api, cwd: `${root}/../backend` },
    {
      ...site,
      command: 'npm run build && npm run preview -- --config e2e/vite.https.ts --port 4174 --strictPort',
      cwd: root,
      url: SITE,
      ignoreHTTPSErrors: true,
    },
  ],
})
