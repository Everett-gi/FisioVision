// Gera content/anatomia/catalogo.json e os modelos em content/anatomia/modelos, a partir das malhas do Anatomed,
// das peças do Atlas Anatômico e dos nomes em *-pt.tsv.
// Uso (mantenedor): npm ci e npm run gerar, nesta pasta.
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { attachmentsOf } from './fixacoes.mjs'
import { flowFrom } from './fluxo.mjs'
import { anatomed, atlas, fetchOnce, PARTS_URL } from './fontes.mjs'
import { distance, join, nearestOnSurface, outward, pointsOf, readParts, simplify, weld } from './geometria.mjs'
import { fitBodies } from './encaixe.mjs'
import { writeModel } from './modelos.mjs'
import { areasOf, BONE_AREAS, mainRegion } from './regioes.mjs'
import { tissueOf } from './tecidos.mjs'

const root = new URL('../../', import.meta.url)
const MODELS_SOURCE = 'anatomed-modelos-3d'
const ATLAS_SOURCE = 'atlas-anatomico-modelos'
const NAMES_SOURCE = 'z-anatomy-ta2'
/** Um arquivo por linha: o palco baixa cada um só quando precisa dele. */
const MODELS = [
  ['esqueletico', 'Esquelético'],
  ['articular', 'Articular'],
  ['muscular', 'Muscular'],
  ['nervoso', 'Nervoso'],
  ['cardiovascular', 'Cardiovascular'],
  ['respiratorio', 'Respiratório'],
  ['digestorio', 'Digestório'],
  ['urinario', 'Urinário'],
  ['genital-masculino', 'Genital masculino'],
  ['genital-feminino', 'Genital feminino'],
  ['endocrino', 'Endócrino e linfático'],
  ['tegumentar', 'Tegumentar'],
  ['tegumentar-feminino', 'Pele do corpo feminino'],
  ['muscular-envoltorios', 'Fáscias, bolsas e bainhas'],
  ['respiratorio-segmentos', 'Segmentos broncopulmonares'],
  ['respiratorio-interno', 'Pulmões por dentro'],
  ['fixacoes', 'Fixações dos músculos'],
]
const SIDES = { l: 'ESQUERDO', r: 'DIREITO' }
// Sobras do arquivo de origem: moldura, texto de ajuda e peças sem nome.
const NOT_ANATOMY = new Set(['Frame', 'HOW TO ...', '?x', '????????'])
// Osso do modelo que é cartilagem da laringe ou do nariz, dente ou seio: cada um no sistema a que pertence.
const OUT_OF_SKELETON = [
  ['respiratorio', /thyroid|cricoid|arytenoid|corniculate|nasal (septal )?cartilage|alar cartilage|sinus of|cells of/i],
  ['digestorio', /tooth|incisor|canine|premolar|molar/i],
]

const slug = (text) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
const tidy = (name) => name.replace(/\.\d+$/, '').replace(/^\((.*)\)$/, '$1').trim()
const table = async (file) =>
  (await readFile(new URL(file, import.meta.url), 'utf8'))
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith('#'))
    .map((line) => line.split('\t'))
const list = (text) => (text ? text.split('|') : [])
const step = (text) => console.log(`· ${text}`)

// 1. Nomes
const terms = (await table('termos-pt.tsv')).map(([pt, match, region, number]) => ({
  pt,
  regex: new RegExp(match, 'i'),
  region: region || null,
  number: Number(number),
}))
const exact = [
  ...(await table('partes-moles-pt.tsv')).map(([pt, names, region, number, others]) => ({
    pt,
    names: list(names),
    region,
    number: Number(number),
    others: list(others),
  })),
  ...(await table('sistemas-pt.tsv')).map(([pt, names, system, number, others]) => ({
    pt,
    names: list(names),
    system,
    number: Number(number),
    others: list(others),
  })),
]
const byName = new Map(exact.flatMap((term) => term.names.map((name) => [name, term])))
const complement = (await table('complemento-pt.tsv')).map(([id, pt, model, number, en, tissue, others]) => ({
  id,
  pt,
  model,
  number: Number(number),
  en,
  tissue,
  others: list(others),
}))

// O que foi conferido com a lista da fonte: vale para aquele nome com aquele número. Mudou um dos dois, volta a esperar.
const reviewed = new Set((await table('conferidos.tsv')).map(([id, name, number]) => `${id}|${name}|${number}`))
// Nome trocado no arquivo de origem: a peça é outra. Sem termo na TA2, a tela mostra este nome em inglês.
const WRONG_NAMES = new Map([
  ['Insula (Subcentral gyrus and ant. and post. sulci*)', 'Subcentral gyrus and subcentral sulci'],
])

// 2. Malhas
step('lendo as malhas')
const upstream = JSON.parse(await fetchOnce('parts-catalog.json', PARTS_URL)).parts
const SYSTEMS = ['skeleton', 'joints', 'muscles', 'nerves', 'vessels', 'organs', 'lymphoid', 'regions', 'insertions']
const meshes = new Map()
let labels = []
for (const system of SYSTEMS) {
  const ids = new Set(upstream.filter((part) => part.system === system).map((part) => part.id))
  const read = await readParts(await anatomed(system), (name) => ids.has(name))
  // Pele e área pintada são cascas abertas: nelas "para fora" não se mede pelo volume.
  const open = system === 'regions' || system === 'insertions'
  for (const [id, mesh] of read.parts) meshes.set(`${system}|${id}`, open ? weld(mesh) : outward(weld(mesh)))
  if (system === 'skeleton') labels = read.labels
}

// 3. Conceitos
const concepts = new Map()
const structures = []
const used = new Set()
const taken = new Set()
// "Canal central" e "Canal central'" dariam o mesmo id: o segundo ganha um número.
const unique = (id, n = 1) => {
  const candidate = n === 1 ? id : `${id}-${n}`
  if (taken.has(candidate)) return unique(id, n + 1)
  taken.add(candidate)
  return candidate
}
for (const part of upstream) {
  const en = tidy(part.name_en)
  if (!SYSTEMS.includes(part.system) || part.system === 'insertions' || NOT_ANATOMY.has(en)) continue
  const skeleton = part.system === 'skeleton'
  // Fáscia, bolsa e bainha levam o nome do músculo, mas não são o músculo.
  const nameable = skeleton || (part.system === 'muscles' && !/fascia|bursa|sheath/i.test(en))
  const term = nameable && terms.find((t) => Boolean(t.region) === !skeleton && t.regex.test(en))
  const soft = !skeleton && !term && byName.get(en)
  if (!skeleton && !term && !soft) throw new Error(`Sem nome nem sistema: ponha "${en}" num dos *-pt.tsv`)
  used.add(term || soft)
  const pt = term ? term.pt.replace('$1', en.match(term.regex)[1] ?? '') : soft ? soft.pt : null
  const cited = term || (soft?.number ? soft : null)
  // Partes de uma mesma estrutura (cabeça longa, parte profunda) viram um conceito só quando a fonte o nomeia.
  const grouped = skeleton ? false : term ? true : soft.names.length > 1
  const key = `${part.system}--${slug(grouped ? pt : en)}`
  const tissue = tissueOf(part.system, en, cited?.number ?? 0)
  const wrapping = tissue === 'fascia' || tissue === 'bolsa'
  const model =
    soft?.system ??
    (skeleton
      ? (OUT_OF_SKELETON.find(([, rule]) => rule.test(en))?.[0] ?? 'esqueletico')
      : part.system === 'joints'
        ? 'articular'
        : wrapping
          ? 'muscular-envoltorios'
          : 'muscular')
  const concept = concepts.get(key) ?? {
    id: key,
    la: grouped ? null : tidy(part.name_lat) || null,
    en: grouped ? null : en,
    pt: cited ? { name: pt, source: NAMES_SOURCE, page: cited.number } : null,
    others: soft?.others ?? [],
    region: term?.region ?? soft?.region ?? null,
    areas: [],
    structures: [],
    landmarks: [],
  }
  const structure = {
    id: unique(`${part.system}--${slug(part.id)}`),
    model,
    side: SIDES[part.side] ?? 'MEDIANO',
    en,
    la: tidy(part.name_lat) || null,
    tissue,
    mesh: meshes.get(`${part.system}|${part.id}`),
  }
  concept.structures.push(structure)
  structures.push(structure)
  concepts.set(key, concept)
}

step('encaixando as peças do Atlas Anatômico')
const toOurs = fitBodies(
  (await readParts(await atlas('esqueletico'))).parts,
  new Map(structures.filter((s) => s.model === 'esqueletico').map((s) => [s.id, s.mesh])),
)
const borrowed = new Map()
for (const file of ['genital-feminino', 'tegumentar', 'urinario', 'digestorio', 'respiratorio', 'nervoso', 'endocrino'])
  for (const [id, mesh] of (await readParts(await atlas(file))).parts) borrowed.set(id, mesh)
for (const piece of complement) {
  const found = ['__D', '__E', ''].flatMap((side) => (borrowed.has(piece.id + side) ? [side] : []))
  if (!found.length) throw new Error(`Peça que não está no Atlas Anatômico: ${piece.id}`)
  const key = `atlas--${piece.id}`
  const parts = found.map((side) => ({
    id: `${key}${side.replace('__D', '-r').replace('__E', '-l')}`,
    model: piece.model,
    side: { __D: 'DIREITO', __E: 'ESQUERDO', '': 'MEDIANO' }[side],
    en: piece.en,
    la: null,
    tissue: piece.tissue,
    mesh: weld(toOurs(borrowed.get(piece.id + side))),
  }))
  structures.push(...parts)
  concepts.set(key, {
    id: key,
    la: null,
    en: piece.en,
    pt: { name: piece.pt, source: NAMES_SOURCE, page: piece.number },
    others: piece.others,
    region: null,
    areas: [],
    structures: parts,
    landmarks: [],
    modelSource: ATLAS_SOURCE,
  })
}

for (const concept of concepts.values()) {
  const names = new Set(concept.structures.map((s) => s.en))
  const renamed = WRONG_NAMES.get(concept.en)
  if (renamed) Object.assign(concept, { en: renamed, la: '' })
  if (concept.pt && reviewed.has(`${concept.id}|${concept.pt.name}|${concept.pt.page}`)) concept.pt.reviewed = true
  const latin = new Set(concept.structures.map((s) => s.la))
  concept.en ??= names.size === 1 ? [...names][0] : [...names].join(' + ')
  concept.la ??= latin.size === 1 ? [...latin][0] : null
  concept.la ||= null
}
const ids = structures.map((s) => s.id)
if (new Set(ids).size !== ids.length) throw new Error('Há estruturas com o mesmo id')
const orphans = [...terms, ...exact].filter((t) => !used.has(t)).map((t) => t.pt)
if (orphans.length) console.warn('Termos sem malha no modelo:', orphans.join(', '))

// 4. Regiões
step('situando cada estrutura')
const boneConcepts = [...concepts.values()].filter((c) => c.structures[0].model === 'esqueletico')
for (const bone of boneConcepts) bone.areas = BONE_AREAS.find(([rule]) => rule.test(bone.en))[1]
const locate = areasOf(boneConcepts)
for (const concept of concepts.values()) {
  if (!concept.areas.length) concept.areas = locate(concept)
  concept.region ??= mainRegion(concept.areas[0])
}

// 5. Acidentes ósseos
step('achando os acidentes ósseos')
const TOUCH = 0.008
const GAPS = /foram|hiat|notch|canal/i
const labelText = (name) => name.replace(/\.t(\.\d+)?$/, '').replace(/^\((.*)\)$/, '$1').trim()
const conceptOf = new Map([...concepts.values()].flatMap((c) => c.structures.map((s) => [s.id, c])))
const structureOf = new Map(structures.map((s) => [s.id, s]))
const round = (point, digits) => point.map((value) => Number(value.toFixed(digits)))
const marks = new Map()
for (const { part, text, points } of labels) {
  const bone = structureOf.get(`skeleton--${slug(part)}`)
  // As duas pontas do traço: a que toca o osso é o ponto; a outra diz de onde ele se vê.
  let ends = [points[0], points[0]]
  for (const a of points) for (const b of points) if (distance(a, b) > distance(...ends)) ends = [a, b]
  const [near, far] = ends
    .map((end) => ({ end, ...nearestOnSurface(end, bone.mesh) }))
    .sort((a, b) => a.distance - b.distance)
  const length = distance(near.end, far.end)
  marks.set(`${conceptOf.get(bone.id).id}|${labelText(text)}`, {
    at: round(near.distance <= TOUCH ? near.point : near.end, 4),
    view: round(far.end.map((v, i) => (v - near.end[i]) / length), 2),
    distance: near.distance,
  })
}
const points = new Map(
  (await table('pontos.tsv')).map(([bone, number, ...values]) => {
    const [x, y, z, vx, vy, vz] = values.map(Number)
    return [`${bone}|${number}`, { at: [x, y, z], view: [vx, vy, vz] }]
  }),
)
const landmarkRows = await table('acidentes-pt.tsv')
for (const [bone, pt, label, number] of landmarkRows) {
  const concept = concepts.get(`skeleton--${bone}`)
  if (!concept) throw new Error(`Acidente de osso que não existe: ${bone}`)
  const mark = label ? marks.get(`${concept.id}|${label}`) : null
  if (label && !mark) throw new Error(`Rótulo que não está no modelo: ${label} (${bone})`)
  const own = points.get(`${bone}|${number}`)
  // Rótulo que o modelo pendurou no osso errado: longe dele e sem ser um vão.
  const placed = own ?? (mark && (mark.distance <= TOUCH || GAPS.test(label)) ? mark : null)
  if (!placed) throw new Error(`Acidente sem ponto: ${pt} (${bone}). Ponha o lugar em pontos.tsv`)
  concept.landmarks.push({
    id: `${bone}--${slug(pt)}`,
    name: pt,
    source: NAMES_SOURCE,
    page: Number(number),
    at: placed.at,
    view: placed.view,
  })
}
const listed = new Set(landmarkRows.map(([bone, , , number]) => `${bone}|${number}`))
const stray = [...points.keys()].filter((key) => !listed.has(key))
if (stray.length) throw new Error(`Ponto de acidente que não está na lista: ${stray}`)
const landmarkIds = [...concepts.values()].flatMap((c) => c.landmarks.map((l) => l.id))
if (new Set(landmarkIds).size !== landmarkIds.length) throw new Error('Há acidentes com o mesmo id')

// 6. Onde cada músculo se prende
step('ligando músculos e ossos')
const patches = upstream
  .filter((part) => part.system === 'insertions' && meshes.has(`insertions|${part.id}`))
  .map((part) => ({
    id: `fixacao--${slug(part.id)}`,
    en: tidy(part.name_en),
    side: SIDES[part.side] ?? 'MEDIANO',
    mesh: meshes.get(`insertions|${part.id}`),
  }))
const attachments = attachmentsOf(patches, structures, conceptOf)
const fixed = new Set(attachments.map((a) => a.id))
for (const patch of patches)
  if (fixed.has(patch.id)) structures.push({ ...patch, model: 'fixacoes', tissue: 'fixacao' })

// 7. Arquivos
const TUBE = /^(nervo|arteria|veia|porta|arteria-pulmonar|veia-pulmonar|linfa)$/
const SOLID = /^(osso|cartilagem|dente)$/
const detail = (tissue) =>
  TUBE.test(tissue)
    ? { normal: [0.12, 0.0003], leve: [0.05, 0.0008] }
    : SOLID.test(tissue)
      ? { normal: [0.9, 0.0001], leve: [0.3, 0.0008] }
      : { normal: [0.5, 0.0003], leve: [0.18, 0.0012] }
const folder = new URL('content/anatomia/modelos/', root)
await mkdir(folder, { recursive: true })
const models = MODELS.map(([id, name]) => ({ id, name, source: MODELS_SOURCE }))
for (const [quality, suffix] of [
  ['normal', ''],
  ['leve', '-leve'],
]) {
  step(`versão ${quality}: simplificando`)
  const shapes = new Map(structures.map((s) => [s.id, simplify(s.mesh, ...detail(s.tissue)[quality])]))
  step(`versão ${quality}: medindo o caminho do sangue e dos impulsos`)
  const flow = flows(shapes)
  for (const model of models) {
    const parts = structures
      .filter((s) => s.model === model.id)
      .map((s) => ({ id: s.id, tissue: s.tissue, mesh: shapes.get(s.id), flow: flow.get(s.id) }))
    const file = `${model.id}${suffix}.glb`
    const bytes = await writeModel(parts)
    await writeFile(new URL(file, folder), bytes)
    const entry = { file, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length }
    if (suffix) model.light = entry
    else Object.assign(model, entry)
    const triangles = parts.reduce((sum, p) => sum + p.mesh.indices.length / 3, 0)
    console.log(`  ${file}: ${parts.length} peças, ${triangles} triângulos, ${Math.round(bytes.length / 1024)} KB`)
  }
}

function flows(shapes) {
  const of = (...tissues) =>
    new Map(structures.filter((s) => tissues.includes(s.tissue) && s.model !== 'fixacoes').map((s) => [s.id, shapes.get(s.id)]))
  const from = (rule) => pointsOf(join(structures.filter((s) => rule.test(s.id)).map((s) => shapes.get(s.id))))
  const cord = from(/^nerves--(medulla-oblongata|pons|midbrain|white-matter-of-spinal-cord)/)
  const top = Math.max(...cord.map((p) => p[1]))
  const tracts = new Map(
    [...of('trato-ascendente', 'trato-descendente')].map(([id, mesh]) => [
      id,
      Float32Array.from(pointsOf(mesh), (p) => top - p[1]),
    ]),
  )
  return new Map([
    ...flowFrom(of('arteria'), from(/^vessels--left-ventricle/)),
    ...flowFrom(of('veia'), from(/^vessels--right-atrium/)),
    ...flowFrom(of('porta'), from(/^organs--liver/)),
    ...flowFrom(of('arteria-pulmonar'), from(/^vessels--right-ventricle/)),
    ...flowFrom(of('veia-pulmonar'), from(/^vessels--left-atrium/)),
    ...flowFrom(of('nervo'), cord),
    ...tracts,
  ])
}

// 8. Catálogo
const catalog = [...concepts.values()].sort((a, b) => a.id.localeCompare(b.id, 'en'))
const lines = (items) => items.map((item) => `  ${JSON.stringify(item)}`).join(',\n')
await writeFile(
  new URL('content/anatomia/catalogo.json', root),
  `{"models": ${JSON.stringify(models, null, 1)},\n"concepts": [\n${lines(
    catalog.map((c) => ({
      ...c,
      structures: c.structures.map(({ id, model, side }) => ({ id, model, side })),
    })),
  )}\n],\n"attachments": [\n${lines(attachments)}\n]}\n`,
)
const named = catalog.filter((c) => c.pt).length
const waiting = catalog.filter((c) => c.pt && !c.pt.reviewed)
if (waiting.length) console.warn(`${waiting.length} nomes a conferir: ${waiting.slice(0, 5).map((c) => c.pt.name)}…`)
console.log(
  `${catalog.length} conceitos, ${ids.length} estruturas, ${named} com nome em português citado, ` +
    `${landmarkIds.length} acidentes ósseos, ${attachments.length} fixações`,
)
