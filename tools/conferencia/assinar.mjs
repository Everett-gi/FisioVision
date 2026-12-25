// Registra que a IA conferiu um arquivo com as fontes: grava o dia e o SHA-256 dele (ADR-0017 e ADR-0019).
// Casos e protocolos vão pelo id, em content/conferencia-clinica.json; fichas, pelo nome do arquivo, em
// content/conferencia-fichas.json. Rode só depois de comparar cada afirmação com a página citada.
//
//   node tools/conferencia/assinar.mjs 2026-12-25 caso-dor-no-pescoco avc-hospital
//   node tools/conferencia/assinar.mjs 2026-12-26 nervos-do-braco.json
//   node tools/conferencia/assinar.mjs --ver
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const content = new URL('../../content/', import.meta.url)
const text = (path) => readFileSync(new URL(path, content), 'utf8').replaceAll('\r\n', '\n')
const digest = (body) => createHash('sha256').update(body).digest('hex')
const read = (name) => {
  try {
    return JSON.parse(text(name))
  } catch (e) {
    if (e.code === 'ENOENT') return {}
    throw e
  }
}
const list = (folder) => readdirSync(new URL(`${folder}/`, content))
const books = [
  {
    target: 'conferencia-clinica.json',
    files: ['casos', 'protocolos'].flatMap((folder) =>
      list(folder).map((name) => {
        const body = text(`${folder}/${name}`)
        return [JSON.parse(body).id, digest(body)]
      }),
    ),
  },
  {
    target: 'conferencia-fichas.json',
    // Os quatro primeiros arquivos vêm de antes do selo e não têm "type": ficam fora até alguém reler.
    files: list('fichas')
      .map((name) => [name, text(`fichas/${name}`)])
      .filter(([, body]) => body.includes('"type"'))
      .map(([name, body]) => [name, digest(body)]),
  },
].map((book) => ({ ...book, files: new Map(book.files), signed: read(book.target) }))
const [day, ...ids] = process.argv.slice(2)

if (day === '--ver') {
  const open = books.flatMap(({ files, signed }) =>
    [...files].filter(([id, sha256]) => signed[id]?.sha256 !== sha256).map(([id]) => id),
  )
  const total = books.reduce((sum, { files }) => sum + files.size, 0)
  console.log(open.length ? `Sem conferência que valha: ${open.join(', ')}` : `Os ${total} estão conferidos.`)
  process.exit(open.length ? 1 : 0)
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '') || !ids.length) {
  console.error('Uso: node tools/conferencia/assinar.mjs AAAA-MM-DD id [id…]')
  process.exit(2)
}
for (const id of ids) {
  const book = books.find(({ files }) => files.has(id))
  if (!book) throw new Error(`Não existe caso, protocolo nem arquivo de fichas com tipo com o nome ${id}`)
  book.signed[id] = { date: day, sha256: book.files.get(id) }
  const sorted = Object.fromEntries(Object.entries(book.signed).sort(([a], [b]) => a.localeCompare(b)))
  writeFileSync(new URL(book.target, content), `${JSON.stringify(sorted, null, 1)}\n`)
}
console.log(`${ids.length} registrados`)
