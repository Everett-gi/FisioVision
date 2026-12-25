import { BookText } from 'lucide-react'
import { useLocation } from 'react-router-dom'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CardSource } from '../api/client'
import { Link } from '../nav'
import { Place } from './parts'
import css from './sources.module.css'

interface SourcesPref {
  shown: boolean
  toggle: () => void
}

/** Se as fontes aparecem junto do texto. Começa desligado e fica guardado neste aparelho (ADR-0018). */
export const useSourcesPref = create<SourcesPref>()(
  persist((set) => ({ shown: false, toggle: () => set((old) => ({ shown: !old.shown })) }), {
    name: 'fontes',
  }),
)

/** Na administração elas aparecem sempre: é ali que se confere. */
export function useSourcesShown(): boolean {
  const { pathname } = useLocation()
  const shown = useSourcesPref((state) => state.shown)
  return shown || pathname.startsWith('/admin')
}

/** Telas em que o texto cita página. No laboratório o controle fica no palco e na ficha. */
const CITED = /^\/(estudar\/(leitura|sessao)|(casos|protocolos|mapas)\/.+|questoes\/(?!desempenho).+)/

/** Um lugar só para ligar e desligar as fontes, no alto de toda tela que cita. */
export function SourcesSwitch() {
  const { pathname } = useLocation()
  const { shown, toggle } = useSourcesPref()
  if (!CITED.test(pathname)) return null
  return (
    <button
      type="button"
      className={css.switch}
      aria-pressed={shown}
      title={shown ? 'Esconder as fontes do texto' : 'Mostrar as fontes no texto'}
      onClick={toggle}
    >
      <BookText size={20} aria-hidden="true" /> Fontes
    </button>
  )
}

/** De onde vem a resposta de um cartão ou de uma questão. */
export function SourceList({ sources }: { sources: CardSource[] }) {
  if (!useSourcesShown()) return null
  return (
    <ul className={css.list} aria-label="Fonte">
      {sources.map((s) => (
        <li key={`${s.sourceId}-${s.pageStart}`}>
          <Link to="/acervo" hash={s.sourceId}>
            {s.title}, <Place sourceId={s.sourceId} page={s.pageStart} end={s.pageEnd} />
          </Link>
        </li>
      ))}
    </ul>
  )
}
