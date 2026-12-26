import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const proxy = { '/api': process.env.API_URL ?? 'http://localhost:8080' }

// A política de segurança mora em deploy/site.caddy. O preview (e os testes e2e) usa a mesma, lida de lá.
const caddyfile = readFileSync(new URL('../deploy/site.caddy', import.meta.url), 'utf8')
const csp = /Content-Security-Policy "([^"]+)"/.exec(caddyfile)?.[1]
if (!csp) throw new Error('deploy/site.caddy está sem Content-Security-Policy')

/** Letras de outros alfabetos: o navegador só busca a que a tela usa, e o app não usa estas. */
const UNUSED = /-(cyrillic|greek|vietnamese)[-.]/

/**
 * Escreve em `sw.js` a lista do que o app guarda para abrir sem internet: o que esta montagem gerou e o que há em
 * `public`. A versão sai do conteúdo, então montagem igual não faz ninguém baixar de novo.
 */
function screens(): Plugin {
  return {
    name: 'fisionation-telas',
    enforce: 'post',
    generateBundle(_, bundle) {
      const worker = bundle['sw.js']
      if (worker?.type !== 'chunk') throw new Error('A montagem ficou sem sw.js')
      const folder = fileURLToPath(new URL('public', import.meta.url))
      const fixed = readdirSync(folder, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => relative(folder, join(entry.parentPath, entry.name)).replaceAll('\\', '/'))
      const made = Object.keys(bundle).filter((name) => name !== 'sw.js' && !UNUSED.test(name))
      const files = [...new Set([...made, ...fixed])].sort()
      const hash = createHash('sha256')
      for (const name of files) {
        const item = bundle[name]
        const text = item
          ? item.type === 'chunk'
            ? item.code
            : item.source
          : readFileSync(join(folder, name))
        hash.update(name).update(text)
      }
      worker.code = worker.code
        .replaceAll('__ARQUIVOS__', JSON.stringify(files.map((name) => `/${name}`)))
        .replaceAll('__VERSAO__', JSON.stringify(hash.digest('hex').slice(0, 12)))
    },
  }
}

export default defineConfig({
  plugins: [react(), screens()],
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy, headers: { 'Content-Security-Policy': csp } },
  build: {
    target: 'es2024',
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 1100,
    rolldownOptions: {
      input: { index: 'index.html', sw: 'src/sw.ts' },
      // O guardião precisa de endereço fixo, na raiz: é o lugar dele que diz de que páginas ele cuida.
      output: { entryFileNames: ({ name }) => (name === 'sw' ? 'sw.js' : 'assets/[name]-[hash].js') },
    },
  },
})
