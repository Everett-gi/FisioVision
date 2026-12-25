import { useQuery } from '@tanstack/react-query'
import { Check, CircleDashed, RotateCw } from 'lucide-react'
import { type ReactNode, useEffect } from 'react'
import { type CitedName, type Concept, sourcesQuery } from '../api/client'
import { displayName } from '../lab/anatomy'
import { Link } from '../nav'
import { items, pages } from '../study/words'
import css from './parts.module.css'

/** Título da página que mostra um item: vai também para a aba, que é o que o leitor de tela anuncia primeiro. */
export function PageTitle({ children, className }: { children: string; className?: string }) {
  useEffect(() => {
    document.title = `${children} · fisionation`
  }, [children])
  return <h1 className={className}>{children}</h1>
}

export function Notice({
  title,
  children,
  retry,
}: {
  title: string
  children?: ReactNode
  retry?: () => void
}) {
  return (
    <div className={css.notice} role="status">
      <h2>{title}</h2>
      {children && <p>{children}</p>}
      {retry && (
        <button type="button" className={css.button} onClick={retry}>
          <RotateCw size={18} aria-hidden="true" /> Tentar de novo
        </button>
      )}
    </div>
  )
}

/** Barras no lugar do texto que vem, para a página não pular quando chega. */
export function Skeleton({ lines = 4, label }: { lines?: number; label: string }) {
  return (
    <div className={css.skeleton} role="status">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: barras idênticas e fixas
        <span key={i} style={{ inlineSize: `${92 - ((i * 17) % 40)}%` }} />
      ))}
    </div>
  )
}

export function ConceptName({ concept }: { concept: Concept }) {
  const { text, lang } = displayName(concept)
  return lang === 'pt-BR' ? text : <i lang={lang}>{text}</i>
}

const STATES: Record<CitedName['state'], string> = {
  RASCUNHO: 'Rascunho',
  EM_REVISAO: 'Aguarda revisão',
  APROVADO: 'Conferido',
  PUBLICADO: 'Publicado',
  ARQUIVADO: 'Arquivado',
}

export function EditorialBadge({ state }: { state: CitedName['state'] }) {
  const reviewed = state === 'APROVADO' || state === 'PUBLICADO'
  return (
    <span className={css.badge} data-reviewed={reviewed}>
      {reviewed ? <Check size={14} aria-hidden="true" /> : <CircleDashed size={14} aria-hidden="true" />}
      {STATES[state]}
    </span>
  )
}

/** Onde está na fonte: a página do PDF ou, num site, o número do item. */
export function Place({ sourceId, page, end = page }: { sourceId: string; page: number; end?: number }) {
  const { data } = useQuery(sourcesQuery)
  return data?.find((s) => s.id === sourceId)?.type === 'SITE' ? items(page, end) : pages(page, end)
}

export function Citation({ sourceId, page, end = page }: { sourceId: string; page: number; end?: number }) {
  const { data } = useQuery(sourcesQuery)
  const source = data?.find((s) => s.id === sourceId)
  return (
    <Link to="/acervo" hash={sourceId} className={css.citation}>
      {source?.title ?? 'Fonte'}, <Place sourceId={sourceId} page={page} end={end} />
    </Link>
  )
}
