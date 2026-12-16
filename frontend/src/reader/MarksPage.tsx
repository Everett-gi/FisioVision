import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect, useState } from 'react'
import { api, type MarkColor, unwrap } from '../api/client'
import { NeedsAccount } from '../study/StudyPage'
import { formCss } from '../ui/forms'
import { Notice, Skeleton } from '../ui/parts'
import css from './Reader.module.css'
import { COLOR_LABELS, COLORS } from './words'

export function MarksPage() {
  return (
    <NeedsAccount>
      <Marks />
    </NeedsAccount>
  )
}

/** Todas as marcações da pessoa, de todos os PDFs, com busca no trecho e na nota e filtro por cor. */
function Marks() {
  const search = useSearch({ from: '/acervo/marcacoes' })
  const navigate = useNavigate()
  const [query, setQuery] = useState(search.q ?? '')
  useEffect(() => {
    const timer = setTimeout(() => {
      if ((search.q ?? '') !== query) {
        void navigate({
          to: '/acervo/marcacoes',
          search: { ...search, q: query || undefined },
          replace: true,
        })
      }
    }, 300)
    return () => clearTimeout(timer)
  }, [query, search, navigate])
  const marks = useQuery({
    queryKey: ['library', 'all-marks', search.q, search.cor],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/library/marks', {
          params: { query: { q: search.q, cor: search.cor } },
          signal,
        }),
      ),
  })
  return (
    <div className={css.reader}>
      <header className={css.header}>
        <p>
          <Link to="/acervo">Acervo</Link>
        </p>
        <h1>Suas marcações</h1>
        <p className={css.meta}>Destaques e marcadores de página dos PDFs que você leu. Só você vê.</p>
      </header>
      <div className={css.toolbar}>
        <label className={formCss.field}>
          <span>Buscar no trecho ou na nota</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        <label className={formCss.field}>
          <span>Cor</span>
          <select
            value={search.cor ?? ''}
            onChange={(e) =>
              void navigate({
                to: '/acervo/marcacoes',
                search: { ...search, cor: (e.target.value || undefined) as MarkColor | undefined },
                replace: true,
              })
            }
          >
            <option value="">Todas</option>
            {COLORS.map((c) => (
              <option key={c} value={c}>
                {COLOR_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
      </div>
      {marks.isPending && <Skeleton lines={5} label="Carregando suas marcações" />}
      {marks.isError && (
        <Notice title="Não consegui carregar suas marcações" retry={() => void marks.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {marks.data?.length === 0 && (
        <p className={formCss.hint}>
          {search.q || search.cor ? 'Nenhuma marcação com esse filtro.' : 'Nenhuma marcação ainda.'}
        </p>
      )}
      <ul className={css.list}>
        {(marks.data ?? []).map((mark) => (
          <li key={mark.id} className={css.markRow} data-color={mark.color ?? undefined}>
            <p>
              <strong>{mark.sourceTitle}</strong> · p. {mark.page} ·{' '}
              {mark.kind === 'DESTAQUE' && mark.color
                ? `destaque ${COLOR_LABELS[mark.color].toLowerCase()}`
                : 'marcador'}
            </p>
            {mark.quote && <blockquote>{mark.quote}</blockquote>}
            {mark.note && <p>{mark.note}</p>}
            <Link
              to="/acervo/ler/$sourceId"
              params={{ sourceId: mark.sourceId }}
              search={{ pagina: mark.page }}
            >
              Abrir na página {mark.page}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  )
}
