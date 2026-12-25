// Registra que a IA conferiu casos e protocolos com as fontes: grava o dia e o SHA-256 de cada arquivo em
// content/conferencia-clinica.json (ADR-0017). Rode só depois de comparar cada afirmação com a página citada.
//
//   node tools/conferencia/assinar.mjs 2026-12-25 caso-dor-no-pescoco avc-hospital
//   node tools/conferencia/assinar.mjs --ver
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, writeFileSync } from 'node:fs'

const content = new URL('../../content/', import.meta.url)
const target = new URL('conferencia-clinica.json', content)
const files = new Map(
  ['casos', 'protocolos'].flatMap((folder) =>
    readdirSync(new URL(`${folder}/`, content)).map((name) => {
      const text = readFileSync(new URL(`${folder}/${name}`, content), 'utf8').replaceAll('\r\n', '\n')
      return [JSON.parse(text).id, createHash('sha256').update(text).digest('hex')]
    }),
  ),
)
const read = () => {
  try {
    return JSON.parse(readFileSync(target, 'utf8'))
  } catch (e) {
    if (e.code === 'ENOENT') return {}
    throw e
  }
}
const [day, ...ids] = process.argv.slice(2)
const signed = read()

if (day === '--ver') {
  const open = [...files].filter(([id, sha256]) => signed[id]?.sha256 !== sha256).map(([id]) => id)
  console.log(
    open.length ? `Sem conferência que valha: ${open.join(', ')}` : `Os ${files.size} estão conferidos.`,
  )
  process.exit(open.length ? 1 : 0)
}
if (!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '') || !ids.length) {
  console.error('Uso: node tools/conferencia/assinar.mjs AAAA-MM-DD id [id…]')
  process.exit(2)
}
for (const id of ids) {
  if (!files.has(id)) throw new Error(`Não existe caso nem protocolo com o id ${id}`)
  signed[id] = { date: day, sha256: files.get(id) }
}
const sorted = Object.fromEntries(Object.entries(signed).sort(([a], [b]) => a.localeCompare(b)))
writeFileSync(target, `${JSON.stringify(sorted, null, 1)}\n`)
console.log(`${ids.length} registrados em content/conferencia-clinica.json`)
