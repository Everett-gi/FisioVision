// Baixa os modelos 3D listados em content/anatomia/catalogo.json e confere o SHA-256 de cada um.
// Uso: node tools/anatomia/baixar-modelos.mjs [pasta de destino]
import { createHash } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

// Para usar espelho próprio: FISIOVISION_MODELS_URL=https://...
const BASE =
  process.env.FISIOVISION_MODELS_URL ||
  'https://uafyfwyyqzunabpuftue.supabase.co/storage/v1/object/public/models/releases/2026-10-24-v3/glb'
const root = fileURLToPath(new URL('../../', import.meta.url))
const target = process.argv[2] ?? join(root, 'data/media/anatomia')
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

const { models } = JSON.parse(await readFile(join(root, 'content/anatomia/catalogo.json'), 'utf8'))
await mkdir(target, { recursive: true })
for (const model of models) {
  const file = join(target, model.file)
  const current = await readFile(file).catch(() => null)
  if (current && sha256(current) === model.sha256) {
    console.log(`${model.file}: já está certo`)
    continue
  }
  const response = await fetch(`${BASE}/${model.file}`, { signal: AbortSignal.timeout(120_000) })
  if (!response.ok) throw new Error(`${model.file}: o servidor respondeu ${response.status}`)
  const bytes = Buffer.from(await response.arrayBuffer())
  if (sha256(bytes) !== model.sha256) throw new Error(`${model.file}: conteúdo diferente do catálogo. Nada foi gravado.`)
  await writeFile(`${file}.parcial`, bytes)
  await rename(`${file}.parcial`, file)
  console.log(`${model.file}: baixado (${Math.round(bytes.length / 1024)} KB)`)
}
