import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const proxy = { '/api': process.env.API_URL ?? 'http://localhost:8080' }

// A política de segurança mora em deploy/site.caddy. O preview (e os testes e2e) usa a mesma, lida de lá.
const caddyfile = readFileSync(new URL('../deploy/site.caddy', import.meta.url), 'utf8')
const csp = /Content-Security-Policy "([^"]+)"/.exec(caddyfile)?.[1]
if (!csp) throw new Error('deploy/site.caddy está sem Content-Security-Policy')

export default defineConfig({
  plugins: [react()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy, headers: { 'Content-Security-Policy': csp } },
  build: { target: 'es2024', assetsInlineLimit: 0, chunkSizeWarningLimit: 1100 },
})
