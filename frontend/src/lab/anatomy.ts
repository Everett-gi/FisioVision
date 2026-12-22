import type { Concept, Landmark } from '../api/client'
import { type SystemId, systemOf } from './systems'

export interface DisplayName {
  text: string
  lang: 'pt-BR' | 'la' | 'en'
}

/** Português só com citação. Sem ela, latim (nomenclatura internacional); na falta dele, inglês do modelo. */
export function displayName(concept: Concept): DisplayName {
  if (concept.portugueseName) return { text: concept.portugueseName.name, lang: 'pt-BR' }
  if (concept.latinName) return { text: concept.latinName, lang: 'la' }
  return { text: concept.englishName, lang: 'en' }
}

export const systemOfConcept = (concept: Concept): SystemId => systemOf(concept.structures[0]?.modelId ?? '')

/** O sistema muscular também traz o que envolve e prende o músculo: fáscia, bolsa, bainha, tendão, retináculo. */
const AROUND_MUSCLE =
  /fascia|bursa|sheath|retinaculum|septum|tendon|aponeurosis|ligament|\btract\b|\barch\b|linea alba|trochlea|\bring\b|\btarsus\b/i
export const isMuscle = (concept: Concept) =>
  systemOfConcept(concept) === 'muscular' && !AROUND_MUSCLE.test(concept.englishName)

export const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

const namesOf = (concept: Concept) =>
  normalize(
    [concept.portugueseName?.name, ...concept.otherNames, concept.latinName, concept.englishName]
      .filter(Boolean)
      .join(' '),
  )

const byName = (a: Concept, b: Concept) =>
  Number(!a.portugueseName) - Number(!b.portugueseName) ||
  displayName(a).text.localeCompare(displayName(b).text, 'pt-BR', { numeric: true })

/** Índice: as estruturas de um sistema, com nome citado em português primeiro. */
export const listConcepts = (concepts: readonly Concept[], system: SystemId, areas: readonly string[] = []) =>
  concepts
    .filter(
      (c) => systemOfConcept(c) === system && (!areas.length || c.areas.some((area) => areas.includes(area))),
    )
    .sort(byName)

export interface Found {
  concept: Concept
  /** Quando o que casou foi um acidente do osso, e não o osso. */
  landmark?: Landmark
}

/** Busca em qualquer idioma, sem ligar para acento. Quem começa com o que foi digitado vem antes. */
export function search(concepts: readonly Concept[], text: string, limit = 40): Found[] {
  const words = normalize(text).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const [first = ''] = words
  const matches = (name: string) => words.every((word) => name.includes(word))
  const rank = (name: string) => (name.startsWith(first) ? 0 : name.includes(` ${first}`) ? 1 : 2)
  const found: (Found & { rank: number; name: string })[] = []
  for (const concept of concepts) {
    const own = displayName(concept).text
    if (matches(namesOf(concept))) {
      found.push({ concept, name: own, rank: rank(normalize(own)) + (concept.portugueseName ? 0 : 3) })
    }
    for (const landmark of concept.landmarks) {
      const name = normalize(landmark.name)
      if (matches(name)) found.push({ concept, landmark, name: landmark.name, rank: rank(name) + 0.5 })
    }
  }
  return found
    .sort((a, b) => a.rank - b.rank || a.name.length - b.name.length || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, limit)
    .map(({ concept, landmark }) => (landmark ? { concept, landmark } : { concept }))
}

/** Costela, vértebra e falange se repetem, e o modelo só marca os acidentes em um osso de cada grupo. */
const MODEL_BONES: [RegExp, string[]][] = [
  [/^\w+-rib$/, ['sixth-rib']],
  [/^vertebra-c/, ['vertebra-c4', 'vertebra-l3']],
  [/^vertebra-t/, ['vertebra-t8', 'vertebra-l3']],
  [/^vertebra-l/, ['vertebra-l3']],
  [/-metacarpal-bone$/, ['3d-metacarpal-bone']],
  [/-metatarsal-bone$/, ['third-metatarsal-bone']],
  [/^(proximal|middle)-phalanx-.*-foot$/, ['proximal-phalanx-of-third-finger-of-foot']],
  [/^distal-phalanx-.*-foot$/, ['distal-phalanx-of-third-finger-of-foot']],
  [/^(proximal|middle)-phalanx-/, ['proximal-phalanx-of-3rd-finger']],
  [/^distal-phalanx-/, ['distal-phalanx-of-3d-finger']],
]

/** Os ossos do mesmo grupo em que os acidentes comuns a todos estão marcados. */
export function modelBones(concept: Concept): string[] {
  const [layer, bone = ''] = concept.id.split('--')
  if (layer !== 'skeleton') return []
  const found = MODEL_BONES.find(([rule]) => rule.test(bone))?.[1] ?? []
  return found.map((id) => `skeleton--${id}`).filter((id) => id !== concept.id)
}
