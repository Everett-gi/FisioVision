import { cpSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { defineConfig, devices } from '@playwright/test'

// Sobe o backend de verdade (SQLite cifrado) e o build de produção do frontend.
const java = process.platform === 'win32' ? '.\\gradlew.bat' : './gradlew'

// Banco, arquivos e portas só dos testes: o conteúdo de quem usa o perfil dev não se mistura com o deles.
const API = 'http://localhost:8081'
const SITE = 'http://localhost:4174'
// E2E_DATA aponta para uma pasta vazia quando é preciso repetir o que o CI vê: banco sem nada de antes.
const DATA = process.env.E2E_DATA ?? fileURLToPath(new URL('../data/e2e', import.meta.url))
const models = fileURLToPath(new URL('../data/media/anatomia', import.meta.url))
if (existsSync(models)) {
  cpSync(models, `${DATA}/media/anatomia`, {
    recursive: true,
    force: false,
  })
}

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 3,
  reporter: process.env.CI ? [['html', { open: 'never' }], ['list']] : 'list',
  use: { baseURL: SITE, trace: 'retain-on-failure', locale: 'pt-BR' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'celular', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    {
      command: `${java} bootRun`,
      cwd: '../backend',
      env: {
        SPRING_PROFILES_ACTIVE: 'dev',
        SERVER_PORT: '8081',
        FISIOVISION_DATABASE_PATH: `${DATA}/e2e.db`,
        FISIOVISION_MEDIADIR: `${DATA}/media`,
        // Os testes de tela criam as próprias fichas; as que vêm com o app ocupariam as mesmas estruturas.
        FISIOVISION_CONTENT_DRAFTS: 'false',
        FISIOVISION_IDENTITY_MAILOUTBOX: `${DATA}/correio`,
      },
      url: `${API}/actuator/health/readiness`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
    },
    {
      command: 'npm run build && npm run preview -- --port 4174 --strictPort',
      env: { API_URL: API },
      url: SITE,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
