import type { Catalog, Concept } from '../api/client'

/** Para onde um nome leva: a estrutura e, se for acidente ósseo, qual. */
export interface Target {
  estrutura: string
  acidente?: string
}

export interface Piece {
  text: string
  target?: Target
}

export type Glossary = ReadonlyMap<string, Target>

// Uma letra continua sendo uma letra: a posição no texto sem acento é a mesma do texto original.
const plain = (text: string) =>
  Array.from(text, (char) => {
    const bare = char.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()
    return bare.length === char.length ? bare : char
  }).join('')

const isLetter = (char: string | undefined) => char !== undefined && /[\p{L}\p{N}]/u.test(char)

/**
 * Osso ou músculo com nome que o português usa como adjetivo ou com outro sentido: "nervo plantar", "linha temporal",
 * "martelo de reflexos". Só valem com a palavra "osso" ou "músculo" antes.
 */
const ADJECTIVES = new Set(
  'bigorna estribo frontal lacrimal martelo mentual nasal occipital palatino parietal piramidal plantar semilunar temporal trapezoide zigomatico'.split(
    ' ',
  ),
)

/**
 * Nos outros sistemas, nome de uma palavra só costuma ter outro uso: "joelho reto", "exercício da ponte", "declive".
 * Só estes não confundem.
 */
const PLAIN_ORGANS = new Set(
  'figado estomago pancreas baco traqueia esofago duodeno uretra ureter prostata utero ovario vagina cerebelo talamo hipotalamo'.split(
    ' ',
  ),
)

function namesOf(concept: Concept): string[] {
  const names = [concept.portugueseName?.name ?? [], concept.otherNames].flat()
  const kind = concept.id.startsWith('skeleton--')
    ? 'osso'
    : concept.id.startsWith('muscles--')
      ? 'músculo'
      : undefined
  return names.flatMap((name) => {
    if (!kind && !concept.id.startsWith('joints--') && !name.includes(' ') && !PLAIN_ORGANS.has(plain(name)))
      return []
    const own = [name]
    // "Cruzado anterior" e "colateral medial" bastam numa lista de ligamentos.
    if (/^Ligamento (cruzado|colateral) /.test(name)) own.push(name.replace('Ligamento ', ''))
    // "Nervo trigêmeo (V)": no texto o número costuma vir de outro jeito, ou não vir.
    if (/^Nervo .+ \([IVX]+\)$/.test(name)) own.push(name.replace(/ \([IVX]+\)$/, ''))
    if (!kind || name.includes(' ')) return own
    return ADJECTIVES.has(plain(name)) ? [`${kind} ${name}`] : [...own, `${kind} ${name}`]
  })
}

// Ossos que se repetem têm os mesmos acidentes. Quando o texto não diz de qual, vale o típico do grupo, nesta ordem.
const TYPICAL = [
  'vertebra-l3',
  'vertebra-t8',
  'vertebra-c4',
  'sixth-rib',
  '3d-metacarpal-bone',
  'third-metatarsal-bone',
  'proximal-phalanx-of-3rd-finger',
  'proximal-phalanx-of-third-finger-of-foot',
  'distal-phalanx-of-3d-finger',
  'distal-phalanx-of-third-finger-of-foot',
].map((bone) => `skeleton--${bone}`)

const LEVEL = /^skeleton--(?:vertebra|atlas|axis)-([ctl]\d+)$/
/** O mesmo nome, numa vértebra só: "processo espinhoso" da C7. */
const atLevel = (name: string, level: string) => `${name}|${level}`

/**
 * Nomes em português que levam ao laboratório. Nome que serve a duas estruturas fica de fora, a não ser que sejam
 * ossos do mesmo grupo.
 */
export function buildGlossary(catalog: Pick<Catalog, 'concepts'>): Glossary {
  const collect = (entries: [string, Target][]) => {
    const byName = new Map<string, Map<string, Target>>()
    for (const [name, target] of entries) {
      const key = plain(name)
      byName.set(key, (byName.get(key) ?? new Map()).set(target.estrutura, target))
    }
    return new Map(
      Array.from(byName, ([name, targets]): [string, Target | null] => {
        const [first] = targets.values()
        const typical = TYPICAL.find((id) => targets.has(id)) ?? ''
        return [name, targets.get(typical) ?? (targets.size === 1 && first ? first : null)]
      }),
    )
  }
  const concepts = collect(
    catalog.concepts.flatMap((c) => namesOf(c).map((name): [string, Target] => [name, { estrutura: c.id }])),
  )
  const landmarks = collect(
    catalog.concepts.flatMap((c) =>
      c.landmarks.map((l): [string, Target] => [l.name, { estrutura: c.id, acidente: l.id }]),
    ),
  )
  const byLevel = catalog.concepts.flatMap((c) => {
    const level = LEVEL.exec(c.id)?.[1]
    return level
      ? c.landmarks.map((l): [string, Target] => [
          atLevel(plain(l.name), level),
          { estrutura: c.id, acidente: l.id },
        ])
      : []
  })
  const all = new Map([...landmarks, ...concepts, ...byLevel])
  return new Map([...all].filter((entry): entry is [string, Target] => entry[1] !== null))
}

// Colateral existe em várias articulações. Sem dizer de qual, vale a do nome mais usado, a não ser que o texto fale de outra.
const elsewhere = (name: string, target: Target, text: string) => {
  if (!name.includes('colateral') || / d[eo] /.test(name)) return false
  const elbow = target.estrutura.includes('ulnar') || target.estrutura.includes('radial')
  return /tornozelo|talo|talus|punho|carpo|dedo|polegar/.test(text) || (!elbow && text.includes('cotovelo'))
}

// "Plexo braquial", "artéria braquial", "ligamento supraespinal": o nome do músculo é só adjetivo do que vem antes.
const isAdjective = (name: string, before: string) =>
  !name.includes(' ') && /(^|[^\p{L}])(plexo|arteria|veia|nervo|ligamento)s? $/u.test(before)

const LEVELS = /(?:^|[^\p{L}\p{N}])(c[1-7]|t(?:1[0-2]|[1-9])|l[1-5]|atlas|axis)(?![\p{L}\p{N}])/gu
const REGIONS = /(^|\P{L})(cervica(l|is)|toracicas?|sacro)(?!\p{L})/u
const NAMED_LEVELS: Record<string, string> = { atlas: 'c1', axis: 'c2' }

/** Acidente de vértebra: vai para a que o texto cita. Se ele cita várias, ou só a região, não dá para saber qual é. */
function atVertebra(name: string, target: Target, text: string, glossary: Glossary): Target | undefined {
  if (!target.acidente || !LEVEL.test(target.estrutura)) return target
  const levels = new Set(Array.from(text.matchAll(LEVELS), ([, word = '']) => NAMED_LEVELS[word] ?? word))
  const [only] = levels
  if (only && levels.size === 1) return glossary.get(atLevel(name, only))
  // Nome que só existe numa região, como o forame transversário, continua valendo quando o texto fala dela.
  const everywhere = target.estrutura === TYPICAL[0]
  return everywhere && (levels.size > 1 || REGIONS.test(text)) ? undefined : target
}

/** Parte o texto onde há nome conhecido. Só a primeira vez de cada um vira link: o resto seria ruído. */
export function linkify(text: string, glossary: Glossary): Piece[] {
  const source = text.normalize('NFC')
  const flat = plain(source)
  const longest = Math.max(0, ...Array.from(glossary.keys(), (name) => name.length))
  const seen = new Set<string>()
  const pieces: Piece[] = []
  let start = 0
  for (let i = 0; i < flat.length; ) {
    if (!isLetter(flat[i]) || isLetter(flat[i - 1])) {
      i++
      continue
    }
    let length = Math.min(longest, flat.length - i)
    let target: Target | undefined
    for (; length > 2; length--) {
      if (isLetter(flat[i + length])) continue
      const name = flat.slice(i, i + length)
      target = glossary.get(name)
      if (target && (elsewhere(name, target, flat) || isAdjective(name, flat.slice(0, i)))) target = undefined
      target &&= atVertebra(name, target, flat, glossary)
      if (target) break
    }
    const key = target && `${target.estrutura}|${target.acidente ?? ''}`
    if (!target || !key) {
      i++
      continue
    }
    if (!seen.has(key)) {
      seen.add(key)
      if (i > start) pieces.push({ text: source.slice(start, i) })
      pieces.push({ text: source.slice(i, i + length), target })
      start = i + length
    }
    i += length
  }
  if (start < source.length) pieces.push({ text: source.slice(start) })
  return pieces
}
