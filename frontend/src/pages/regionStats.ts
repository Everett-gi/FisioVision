import type { Catalog, Concept } from '../api/client'
import { isMuscle, systemOfConcept } from '../lab/anatomy'
import type { SystemId } from '../lab/systems'

/** Só conta o que tem nome citado numa fonte: é o que dá para estudar hoje. */
export function citedIn(catalog: Catalog | undefined, regionId: string) {
  const cited = catalog?.concepts.filter((c) => c.regionId === regionId && c.portugueseName) ?? []
  const of = (system: SystemId): Concept[] => cited.filter((concept) => systemOfConcept(concept) === system)
  return { bones: of('esqueletico'), muscles: of('muscular').filter(isMuscle), joints: of('articular') }
}

export const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
