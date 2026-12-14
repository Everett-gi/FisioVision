import type { Concept } from '../api/client'

export type LayerId = 'skeleton' | 'muscles' | 'joints'
export const LAYERS: LayerId[] = ['skeleton', 'muscles', 'joints']

export type Look = 'full' | 'selected' | 'ghost' | 'hidden'

export interface View {
  region?: string
  layers: readonly LayerId[]
  selected?: string
  /** Mostra só a estrutura escolhida. */
  isolated: boolean
  hidden: ReadonlySet<string>
}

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

export const layerOf = (concept: Concept) => concept.structures[0]?.modelId as LayerId | undefined

const inView = (concept: Concept, view: Pick<View, 'region' | 'layers'>) => {
  const layer = layerOf(concept)
  return (
    layer !== undefined && view.layers.includes(layer) && (!view.region || concept.regionId === view.region)
  )
}

export function lookOf(concept: Concept, view: View): Look {
  if (concept.id === view.selected) return 'selected'
  if (!inView(concept, view) || view.hidden.has(concept.id)) return 'hidden'
  if (!view.selected) return 'full'
  return view.isolated ? 'hidden' : 'ghost'
}

export const normalize = (text: string) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase()

/** Ordem da lista: nomes citados em português primeiro, depois alfabética. */
export function listConcepts(
  concepts: readonly Concept[],
  view: Pick<View, 'region' | 'layers'>,
  search: string,
): Concept[] {
  const words = normalize(search).split(/\s+/).filter(Boolean)
  return concepts
    .filter((concept) => {
      if (!inView(concept, view)) return false
      const names = normalize(
        [concept.portugueseName?.name, concept.latinName, concept.englishName].filter(Boolean).join(' '),
      )
      return words.every((word) => names.includes(word))
    })
    .sort(
      (a, b) =>
        Number(!a.portugueseName) - Number(!b.portugueseName) ||
        displayName(a).text.localeCompare(displayName(b).text, 'pt-BR', { numeric: true }),
    )
}

export function parseLayers(value: unknown): LayerId[] {
  const wanted = typeof value === 'string' ? value.split(',') : []
  const layers = LAYERS.filter((layer) => wanted.includes(layer))
  return layers.length ? layers : ['skeleton']
}
