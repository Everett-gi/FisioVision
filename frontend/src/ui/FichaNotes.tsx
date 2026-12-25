import { Bot } from 'lucide-react'
import type { PublishedFicha } from '../api/client'
import { sealLine } from '../clinical/words'
import css from './FichaNotes.module.css'

/** Avisos que valem para a ficha inteira: quem conferiu, e se a fonte fala do grupo e não desta peça (ADR-0019). */
export function FichaNotes({ ficha }: { ficha: Pick<PublishedFicha, 'group' | 'aiCheckedOn' | 'number'> }) {
  const { group, aiCheckedOn, number } = ficha
  if (!group && !aiCheckedOn) return null
  const day =
    aiCheckedOn && new Date(`${aiCheckedOn}T12:00:00`).toLocaleDateString('pt-BR', { dateStyle: 'long' })
  return (
    <div className={css.notes}>
      {group && <p>As fontes falam do grupo, e não só desta peça: {group}.</p>}
      {day && (
        <p>
          <Bot size={18} aria-hidden="true" /> <span>{sealLine('IA', day, number)}</span>
        </p>
      )}
    </div>
  )
}
