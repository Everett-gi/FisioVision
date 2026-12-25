import { Minus, Plus } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import css from './Panels.module.css'

/** Parte do painel que abre e fecha pelo título. */
export function Section({
  title,
  open: start = true,
  children,
}: {
  title: string
  open?: boolean
  children: ReactNode
}) {
  const [open, setOpen] = useState(start)
  const id = useId()
  return (
    <section className={css.section}>
      <h2>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {title}
          {open ? <Minus size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        </button>
      </h2>
      <div id={id} hidden={!open} className={css.sectionBody}>
        {open && children}
      </div>
    </section>
  )
}

/** Parte da ficha que abre pelo título. Quem guarda se está aberta é quem usa. */
export function Fold(props: {
  title: string
  count?: number
  open: boolean
  onToggle: (open: boolean) => void
  children: ReactNode
}) {
  const { title, count, open, onToggle, children } = props
  const id = useId()
  return (
    <section className={css.fold} aria-label={title}>
      <h3>
        <button type="button" aria-expanded={open} aria-controls={id} onClick={() => onToggle(!open)}>
          <span>
            {title}
            {count !== undefined && <small> {count}</small>}
          </span>
          {open ? <Minus size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
        </button>
      </h3>
      <div id={id} hidden={!open} className={css.foldBody}>
        {open && children}
      </div>
    </section>
  )
}

export function Pill(props: {
  pressed?: boolean
  onClick: () => void
  disabled?: boolean
  children: ReactNode
}) {
  const { pressed, onClick, disabled, children } = props
  return (
    <button type="button" className={css.pill} aria-pressed={pressed} onClick={onClick} disabled={disabled}>
      {children}
    </button>
  )
}

export function Tool(props: {
  pressed?: boolean
  onClick: () => void
  disabled?: boolean
  title?: string
  strong?: boolean
  children: ReactNode
}) {
  const { pressed, onClick, disabled, title, strong, children } = props
  return (
    <button
      type="button"
      className={css.tool}
      data-strong={strong}
      aria-pressed={pressed}
      onClick={onClick}
      disabled={disabled}
      title={title}
    >
      {children}
    </button>
  )
}

export function Check(props: { checked: boolean; onChange: () => void; children: ReactNode; hint?: string }) {
  return (
    <label className={css.check}>
      <input type="checkbox" checked={props.checked} onChange={props.onChange} />
      <span>
        {props.children}
        {props.hint && <small> ({props.hint})</small>}
      </span>
    </label>
  )
}

export const Swatch = ({ color }: { color: string }) => (
  <span className={css.swatch} style={{ background: color }} aria-hidden="true" />
)
