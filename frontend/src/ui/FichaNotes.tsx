import { BookCheck } from 'lucide-react'
import type { PublishedFicha } from '../api/client'
import { SOURCES_SEAL } from '../clinical/words'
import css from './FichaNotes.module.css'

/** Avisos que valem para a ficha inteira: se foi conferida com as fontes, e se a fonte fala do grupo e não desta peça (ADR-0019). */
export function FichaNotes({ ficha }: { ficha: Pick<PublishedFicha, 'group' | 'aiCheckedOn'> }) {
  const { group, aiCheckedOn } = ficha
  if (!group && !aiCheckedOn) return null
  return (
    <div className={css.notes}>
      {group && <p>As fontes falam do grupo, e não só desta peça: {group}.</p>}
      {aiCheckedOn && (
        <p>
          <BookCheck size={18} aria-hidden="true" /> <span>{SOURCES_SEAL}</span>
        </p>
      )}
    </div>
  )
}
