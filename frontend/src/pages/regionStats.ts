import type { Catalog, Concept } from '../api/client'
import { layerOf } from '../lab/anatomy'

/** Só conta o que tem nome citado numa fonte: é o que dá para estudar hoje. */
export function citedIn(catalog: Catalog | undefined, regionId: string) {
  const cited = catalog?.concepts.filter((c) => c.regionId === regionId && c.portugueseName) ?? []
  const of = (layer: string): Concept[] => cited.filter((concept) => layerOf(concept) === layer)
  return { bones: of('skeleton'), muscles: of('muscles') }
}

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
