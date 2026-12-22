// De onde vêm as malhas, com a soma de cada arquivo: se o que baixar for diferente, a geração para.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const ANATOMED =
  'https://uafyfwyyqzunabpuftue.supabase.co/storage/v1/object/public/models/releases/2026-10-24-v3/glb'
const ATLAS =
  'https://raw.githubusercontent.com/Sacimia/anatomia/b336ab7d0f23927164da52ddd8934c7a03b5befc/public/modelos'
export const PARTS_URL =
  'https://raw.githubusercontent.com/pitfa19/anatomed-mcp/f4872e0c41634eeed2220d52475c05c52d0dde91/assets/parts-catalog.json'

const cache = new URL('.cache/', import.meta.url)
const sums = new URL('fontes.sha256', import.meta.url)
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

/** Baixa uma vez e guarda em .cache. Arquivo novo entra em fontes.sha256; arquivo conhecido tem de bater. */
export async function fetchOnce(name, url) {
  await mkdir(cache, { recursive: true })
  const file = new URL(name, cache)
  let bytes = await readFile(file).catch(() => null)
  if (!bytes) {
    const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
    if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
    bytes = Buffer.from(await response.arrayBuffer())
    await writeFile(file, bytes)
  }
  const known = new Map(
    (await readFile(sums, 'utf8').catch(() => ''))
      .split('\n')
      .filter(Boolean)
      .map((line) => line.split('  ').reverse()),
  )
  const sum = sha256(bytes)
  if (known.has(name) && known.get(name) !== sum) throw new Error(`${name}: conteúdo diferente do registrado`)
  if (!known.has(name)) {
    known.set(name, sum)
    const lines = [...known].sort().map(([key, value]) => `${value}  ${key}\n`)
    await writeFile(sums, lines.join(''))
  }
  return bytes
}

export const anatomed = (id) => fetchOnce(`anatomed-${id}.glb`, `${ANATOMED}/${id}.glb`)
export const atlas = (id) => fetchOnce(`atlas-${id}.glb`, `${ATLAS}/${id}.glb`)
