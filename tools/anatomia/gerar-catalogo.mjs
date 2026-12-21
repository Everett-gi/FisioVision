// Gera content/anatomia/catalogo.json a partir do catálogo do Anatomed e dos nomes em termos-pt.tsv.
// Uso (mantenedor): node tools/anatomia/gerar-catalogo.mjs
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

const COMMIT = 'f4872e0c41634eeed2220d52475c05c52d0dde91'
const CATALOG_URL = `https://raw.githubusercontent.com/pitfa19/anatomed-mcp/${COMMIT}/assets/parts-catalog.json`
export const MODELS_URL =
  'https://uafyfwyyqzunabpuftue.supabase.co/storage/v1/object/public/models/releases/2026-10-24-v3/glb'
const root = new URL('../../', import.meta.url)
const SOURCE = 'anatomed-modelos-3d'
const NAMES_SOURCE = 'z-anatomy-ta2'
const LAYERS = [
  ['skeleton', 'Ossos'],
  ['muscles', 'Músculos'],
  ['joints', 'Articulações'],
]
const SIDES = { l: 'ESQUERDO', r: 'DIREITO' }

// Região de cada osso: divisão topográfica do plano mestre (3.1). A primeira regra que casar vence.
const BONE_REGIONS = [
  ['membros-inferiores', /hip bone|femur|patella|tibia|fibula|talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|of foot/i],
  ['membros-superiores', /clavicle|scapula|humerus|radius|ulna|scaphoid|lunate|triquetrum|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal|phalanx/i],
  ['tronco', /rib|sternum|xiphoid|vertebra [TL]|sacrum|coccyx/i],
  ['cabeca-e-pescoco', /./],
]

const slug = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const tidy = (name) => name.replace(/\.\d+$/, '').replace(/^\((.*)\)$/, '$1').trim()

async function download(url) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`)
  return Buffer.from(await response.arrayBuffer())
}

const upstream = JSON.parse(await download(CATALOG_URL))
const terms = (await readFile(new URL('termos-pt.tsv', import.meta.url), 'utf8'))
  .split('\n')
  .filter((line) => line && !line.startsWith('#'))
  .map((line) => {
    const [pt, match, region, number] = line.split('\t')
    return { pt, regex: new RegExp(match, 'i'), region: region || null, number: Number(number) }
  })

const media = new URL('data/media/anatomia/', root)
await mkdir(media, { recursive: true })
const models = []
for (const [id, name] of LAYERS) {
  const body = await download(`${MODELS_URL}/${id}.glb`)
  await writeFile(new URL(`${id}.glb`, media), body)
  const sha256 = createHash('sha256').update(body).digest('hex')
  models.push({ id, name, file: `${id}.glb`, sha256, bytes: body.length, source: SOURCE })
}

const concepts = new Map()
const used = new Set()
for (const part of upstream.parts.filter((p) => LAYERS.some(([id]) => id === p.system))) {
  const en = tidy(part.name_en)
  // Partes de um mesmo músculo (cabeça longa, parte clavicular) viram um conceito só quando a fonte o nomeia.
  // Fáscia, bolsa e bainha levam o nome do músculo, mas não são o músculo.
  const nameable = part.system === 'skeleton' || (part.system === 'muscles' && !/fascia|bursa|sheath/i.test(en))
  const term = nameable && terms.find((t) => Boolean(t.region) === (part.system === 'muscles') && t.regex.test(en))
  if (term) used.add(term)
  const pt = term ? term.pt.replace('$1', en.match(term.regex)[1] ?? '') : null
  const grouped = Boolean(term && term.region)
  const key = `${part.system}--${slug(grouped ? pt : en)}`
  const concept = concepts.get(key) ?? {
    id: key,
    la: grouped ? null : tidy(part.name_lat) || null,
    en: grouped ? null : en,
    pt: term ? { name: pt, source: NAMES_SOURCE, page: term.number } : null,
    region: part.system === 'skeleton' ? BONE_REGIONS.find(([, rule]) => rule.test(en))[0] : (term ? term.region : null),
    structures: [],
  }
  concept.structures.push({
    id: `${part.system}--${slug(part.id)}`,
    model: part.system,
    node: part.id,
    side: SIDES[part.side] ?? 'MEDIANO',
    en,
    la: tidy(part.name_lat) || null,
  })
  concepts.set(key, concept)
}

for (const concept of concepts.values()) {
  const names = new Set(concept.structures.map((s) => s.en))
  const latin = new Set(concept.structures.map((s) => s.la))
  concept.en ??= names.size === 1 ? [...names][0] : [...names].join(' + ')
  concept.la ??= latin.size === 1 ? [...latin][0] : null
  concept.structures = concept.structures.map(({ en, la, ...structure }) => structure)
}

const ids = [...concepts.values()].flatMap((c) => c.structures.map((s) => s.id))
if (new Set(ids).size !== ids.length) throw new Error('Há estruturas com o mesmo id')
const orphans = terms.filter((t) => !used.has(t)).map((t) => t.pt)
if (orphans.length) console.warn('Termos sem malha no modelo:', orphans.join(', '))

const list = [...concepts.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'))
const lines = list.map((c) => `  ${JSON.stringify(c)}`).join(',\n')
await writeFile(
  new URL('content/anatomia/catalogo.json', root),
  `{"models": ${JSON.stringify(models, null, 1)},\n"concepts": [\n${lines}\n]}\n`,
)
const named = list.filter((c) => c.pt).length
console.log(`${list.length} conceitos, ${ids.length} estruturas, ${named} com nome em português citado`)
