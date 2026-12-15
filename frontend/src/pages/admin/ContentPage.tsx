import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { api, catalogQuery, type ItemSummary, unwrap } from '../../api/client'
import { displayName, normalize } from '../../lab/anatomy'
import { formCss as css, FormError } from '../../ui/forms'
import { ConceptName, Notice, Skeleton } from '../../ui/parts'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'
import { STATE_LABELS } from './fields'

export type ContentTab = 'CONFERIR' | 'PUBLICADAS' | 'ARQUIVADAS' | 'TODAS'

const TABS: [ContentTab, string][] = [
  ['CONFERIR', 'A conferir'],
  ['PUBLICADAS', 'Publicadas'],
  ['ARQUIVADAS', 'Arquivadas'],
  ['TODAS', 'Todas'],
]

const inTab = (item: ItemSummary, tab: ContentTab) =>
  tab === 'TODAS' ||
  (tab === 'CONFERIR' && item.state !== null && item.state !== undefined && item.state !== 'PUBLICADO') ||
  (tab === 'PUBLICADAS' && item.publishedNumber !== null && item.publishedNumber !== undefined) ||
  (tab === 'ARQUIVADAS' && item.archived)

// Ficha é origem, inserção, ação e inervação: serve a músculo e osso, não a bolsa, bainha ou fáscia.
const NOT_FICHA = /fascia|bursa|sheath|septum|ligament|retinaculum/i

export function ContentPage() {
  const can = useAdmin()
  const search = useSearch({ from: '/admin/conteudo' })
  const tab = search.aba ?? 'CONFERIR'
  const items = useQuery({
    queryKey: ['content', 'items'],
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/content/items')),
  })

  if (can.loading) return <Skeleton lines={6} label="Carregando" />
  if (!can.content) {
    return (
      <Notice title="Administração">
        Sua conta não tem acesso a esta área. <Link to="/">Voltar ao início</Link>
      </Notice>
    )
  }
  const all = items.data ?? []
  const shown = all.filter((item) =>
    search.estrutura ? item.conceptId === search.estrutura : inTab(item, tab),
  )
  const toCheck = all.filter((item) => inTab(item, 'CONFERIR')).length

  return (
    <div className={`${css.page} ${ad.page}`}>
      <header>
        <h1>Conteúdo</h1>
        <p className={ad.lead}>
          Fichas ficam a conferir até você comparar com a página da fonte e publicar. Só o que foi publicado
          aparece para quem estuda.
        </p>
      </header>
      <AdminNav />
      <NewFicha items={items.data} />

      {search.estrutura ? (
        <p>
          Mostrando só uma estrutura.{' '}
          <Link to="/admin/conteudo" search={{}}>
            Ver todas
          </Link>
        </p>
      ) : (
        <nav aria-label="Filtrar fichas" className={ad.tabs}>
          {TABS.map(([key, label]) => (
            <Link
              key={key}
              to="/admin/conteudo"
              search={{ aba: key }}
              className={tab === key ? `${ad.tab} fita` : ad.tab}
              aria-current={tab === key ? 'page' : undefined}
            >
              {label}
              {key === 'CONFERIR' && <span className={ad.count}>{toCheck}</span>}
            </Link>
          ))}
        </nav>
      )}

      {items.isPending && <Skeleton lines={5} label="Carregando fichas" />}
      {items.isError && <FormError message="Não consegui carregar as fichas." />}
      {items.data && shown.length === 0 && (
        <p className={ad.empty}>
          {search.estrutura
            ? 'Esta estrutura ainda não tem ficha.'
            : tab === 'CONFERIR'
              ? 'Nada a conferir. Envie o PDF de uma aula em Fontes e extraia os rascunhos.'
              : 'Nenhuma ficha aqui.'}
        </p>
      )}
      <ul className={css.rows}>
        {shown.map((item) => (
          <li key={item.id}>
            <span>
              <Link to="/admin/conteudo/$itemId" params={{ itemId: item.id }}>
                {item.conceptName ?? 'Sem nome'}
              </Link>
              <small>
                {item.state ? STATE_LABELS[item.state] : 'Arquivada'}
                {item.number && ` · versão ${item.number}`}
                {item.publishedNumber &&
                  item.state !== 'PUBLICADO' &&
                  ` · versão ${item.publishedNumber} no ar`}
                {item.origin === 'EXTRACAO' && ' · extraída da fonte'}
              </small>
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/**
 * Ficha nova: escolhe a estrutura pelo nome, em qualquer idioma. Só sugere depois que as fichas
 * existentes carregam: antes disso ofereceria estrutura que já tem ficha.
 */
function NewFicha({ items }: { items: ItemSummary[] | undefined }) {
  const navigate = useNavigate()
  const catalog = useQuery(catalogQuery)
  const [query, setQuery] = useState('')
  const ready = items !== undefined && catalog.data !== undefined
  const matches = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean)
    if (!words.length || !items || !catalog.data) return []
    const taken = new Set(items.map((i) => i.conceptId))
    return catalog.data.concepts
      .filter((c) => !taken.has(c.id))
      .filter((c) => c.structures[0]?.modelId !== 'joints' && !NOT_FICHA.test(c.englishName))
      .filter((c) => {
        const names = normalize(
          [c.portugueseName?.name, c.latinName, c.englishName].filter(Boolean).join(' '),
        )
        return words.every((w) => names.includes(w))
      })
      .slice(0, 8)
  }, [catalog.data, query, items])
  const create = useMutation({
    mutationFn: async (conceptId: string) =>
      unwrap(await api.POST('/api/v1/admin/content/fichas', { body: { conceptId } })),
    onSuccess: (item) => navigate({ to: '/admin/conteudo/$itemId', params: { itemId: item.id } }),
  })
  return (
    <section className={ad.new} aria-label="Nova ficha">
      <label className={css.field}>
        <span>Nova ficha: buscar estrutura sem ficha</span>
        <input
          className={css.secondary}
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="deltoide, tibialis, rádio"
        />
      </label>
      {matches.length > 0 && (
        <ul className={ad.matches}>
          {matches.map((concept) => (
            <li key={concept.id}>
              <button
                type="button"
                className={ad.match}
                onClick={() => create.mutate(concept.id)}
                disabled={create.isPending}
              >
                <ConceptName concept={concept} />
                {displayName(concept).lang !== 'pt-BR' && <small> sem nome em português citado</small>}
              </button>
            </li>
          ))}
        </ul>
      )}
      <FormError message={create.error instanceof Error ? create.error.message : undefined} />
      {query && !ready && <p className={css.hint}>Carregando estruturas…</p>}
      {query && ready && matches.length === 0 && (
        <p className={css.hint}>Nenhuma estrutura sem ficha com esse nome.</p>
      )}
    </section>
  )
}
