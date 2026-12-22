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
 * Osso ou músculo com nome que o português usa como adjetivo: "nervo plantar", "linha temporal", "seio frontal".
 * Só valem com a palavra "osso" ou "músculo" antes.
 */
const ADJECTIVES = new Set(
  'frontal lacrimal mentual nasal occipital palatino parietal piramidal plantar semilunar temporal trapezoide zigomatico'.split(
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

/** Nomes em português que levam ao laboratório. Nome que serve a duas estruturas fica de fora. */
export function buildGlossary(catalog: Pick<Catalog, 'concepts'>): Glossary {
  const collect = (entries: [string, Target][]) => {
    const found = new Map<string, Target | null>()
    for (const [name, target] of entries) {
      const key = plain(name)
      const other = found.get(key)
      found.set(key, other === undefined || other?.estrutura === target.estrutura ? target : null)
    }
    return found
  }
  const concepts = collect(
    catalog.concepts.flatMap((c) => namesOf(c).map((name): [string, Target] => [name, { estrutura: c.id }])),
  )
  const landmarks = collect(
    catalog.concepts.flatMap((c) =>
      c.landmarks.map((l): [string, Target] => [l.name, { estrutura: c.id, acidente: l.id }]),
    ),
  )
  const all = new Map([...landmarks, ...concepts])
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

// "Processo espinhoso" só tem ponto na L3, que serve de exemplo. Se o texto fala de outra vértebra, levaria ao lugar errado.
const EXAMPLE_VERTEBRA = 'skeleton--vertebra-l3'
const OTHER_VERTEBRA =
  /(^|[^\p{L}\p{N}])(c[1-7]|t([1-9]|1[0-2])|l[1245]|atlas|axis|cervica(l|is)|toracicas?|sacro)(?![\p{L}\p{N}])/u
const otherVertebra = (target: Target, text: string) =>
  target.estrutura === EXAMPLE_VERTEBRA && target.acidente !== undefined && OTHER_VERTEBRA.test(text)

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
      if (
        target &&
        (elsewhere(name, target, flat) || otherVertebra(target, flat) || isAdjective(name, flat.slice(0, i)))
      )
        target = undefined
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
