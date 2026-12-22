import { useMemo, useState } from 'react'
import type { Concept } from '../../api/client'
import { ConceptName } from '../../ui/parts'
import { listConcepts } from '../anatomy'
import { useLab, useLabPrefs } from '../store'
import { SYSTEMS, type SystemId } from '../systems'
import css from './Panels.module.css'
import { Section, Swatch } from './parts'

/** Todas as estruturas em texto. Quem não usa o 3D chega a tudo por aqui. */
export function Index({ concepts, open = false }: { concepts: readonly Concept[]; open?: boolean }) {
  const areas = useLab((state) => state.areas)
  const select = useLab((state) => state.select)
  const selected = useLab((state) => state.selected)
  const favorites = useLabPrefs((state) => state.favorites)
  const [system, setSystem] = useState<SystemId | 'favoritas'>('esqueletico')
  const listed = useMemo(
    () =>
      system === 'favoritas'
        ? concepts.filter((concept) => favorites.includes(concept.id))
        : listConcepts(concepts, system, areas),
    [concepts, system, areas, favorites],
  )
  return (
    <Section title="Índice de estruturas" open={open}>
      <select
        aria-label="Sistema do índice"
        className={css.select}
        value={system}
        onChange={(event) => setSystem(event.target.value as SystemId | 'favoritas')}
      >
        {favorites.length > 0 && <option value="favoritas">Favoritas ({favorites.length})</option>}
        {SYSTEMS.map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <p className={css.note} role="status">
        {listed.length === 1 ? '1 estrutura' : `${listed.length} estruturas`}
      </p>
      <ul className={css.index}>
        {listed.map((concept) => (
          <li key={concept.id}>
            <button
              type="button"
              aria-pressed={concept.id === selected}
              onClick={() => select(concept.id === selected ? undefined : concept.id)}
            >
              {system !== 'favoritas' && (
                <Swatch color={SYSTEMS.find((s) => s.id === system)?.color ?? 'transparent'} />
              )}
              <ConceptName concept={concept} />
            </button>
          </li>
        ))}
      </ul>
    </Section>
  )
}
