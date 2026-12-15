import { useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { api, catalogQuery, type ItemSummary, meQuery, unwrap, type VersionState } from '../../api/client'
import { displayName, normalize } from '../../lab/anatomy'
import { formCss as css, FormError } from '../../ui/forms'
import { ConceptName, Notice, Skeleton } from '../../ui/parts'
import ed from './editorial.module.css'
import { STATE_LABELS } from './fields'

const TABS: [VersionState | 'TODAS', string][] = [
  ['EM_REVISAO', 'Para revisar'],
  ['APROVADO', 'Para publicar'],
  ['RASCUNHO', 'Rascunhos'],
  ['PUBLICADO', 'Publicadas'],
  ['TODAS', 'Todas'],
]

export function useEditorPermissions() {
  const me = useQuery(meQuery)
  const has = (p: string) => Boolean(me.data?.permissions.includes(p))
  return {
    loading: me.isPending,
    read: has('conteudo:ler-rascunho'),
    write: has('conteudo:criar'),
    review: has('conteudo:revisar'),
    publish: has('conteudo:publicar'),
  }
}

export function EditorialPage() {
  const can = useEditorPermissions()
  const search = useSearch({ from: '/editorial' })
  const tab = search.estado ?? (can.review ? 'EM_REVISAO' : 'RASCUNHO')
  const items = useQuery({
    queryKey: ['editorial', 'items'],
    enabled: can.read,
    queryFn: async () => unwrap(await api.GET('/api/v1/editorial/items')),
  })
  const catalog = useQuery(catalogQuery)

  if (can.loading) return <Skeleton lines={6} label="Carregando" />
  if (!can.read) {
    return (
      <Notice title="Área docente">
        Sua conta não tem acesso a esta área. <Link to="/">Voltar ao início</Link>
      </Notice>
    )
  }
  const shown = (items.data ?? []).filter(
    (item) =>
      (!search.estrutura || item.conceptId === search.estrutura) &&
      (search.estrutura || tab === 'TODAS' || item.state === tab),
  )
  const count = (state: VersionState) => items.data?.filter((i) => i.state === state).length ?? 0

  return (
    <div className={`${css.page} ${ed.page}`}>
      <header className={ed.header}>
        <div>
          <h1>Área docente</h1>
          <p>Fichas anatômicas passam por rascunho, revisão de outra pessoa e publicação.</p>
        </div>
        <Link to="/editorial/fontes" className={css.secondary}>
          Fontes
        </Link>
      </header>

      {can.write && catalog.data && <NewFicha items={items.data ?? []} />}

      {search.estrutura ? (
        <p>
          Mostrando só uma estrutura.{' '}
          <Link to="/editorial" search={{}}>
            Ver todas
          </Link>
        </p>
      ) : (
        <nav aria-label="Filtrar por estado" className={ed.tabs}>
          {TABS.map(([state, label]) => (
            <Link
              key={state}
              to="/editorial"
              search={{ estado: state }}
              className={tab === state ? `${ed.tab} fita` : ed.tab}
              aria-current={tab === state ? 'page' : undefined}
            >
              {label}
              {state !== 'TODAS' && state !== 'PUBLICADO' && <span className={ed.count}>{count(state)}</span>}
            </Link>
          ))}
        </nav>
      )}

      {items.isPending && <Skeleton lines={5} label="Carregando fichas" />}
      {items.isError && <FormError message="Não consegui carregar as fichas." />}
      {items.data && shown.length === 0 && (
        <p className={ed.empty}>
          {tab === 'EM_REVISAO'
            ? 'Nada esperando revisão.'
            : tab === 'APROVADO'
              ? 'Nada aprovado esperando publicação.'
              : search.estrutura
                ? 'Esta estrutura ainda não tem ficha.'
                : 'Nenhuma ficha aqui.'}
        </p>
      )}
      <ul className={css.rows}>
        {shown.map((item) => (
          <ItemRow
            key={item.id}
            item={item}
            name={catalog.data && conceptName(catalog.data.concepts, item)}
          />
        ))}
      </ul>
    </div>
  )
}

function conceptName(concepts: { id: string }[], item: ItemSummary) {
  return item.conceptName ?? concepts.find((c) => c.id === item.conceptId)?.id
}

function ItemRow({ item, name }: { item: ItemSummary; name?: string }) {
  return (
    <li>
      <span>
        <Link to="/editorial/$itemId" params={{ itemId: item.id }}>
          {name ?? 'Sem nome'}
        </Link>
        <small>
          {item.state ? STATE_LABELS[item.state] : 'Arquivada'}
          {item.number && ` · versão ${item.number}`}
          {item.publishedNumber && item.state !== 'PUBLICADO' && ` · versão ${item.publishedNumber} no ar`}
          {item.origin === 'EXTRACAO' && ' · extraída da fonte, conferir'}
        </small>
      </span>
    </li>
  )
}

/** Começa uma ficha nova escolhendo a estrutura pelo nome, em qualquer idioma. */
function NewFicha({ items }: { items: ItemSummary[] }) {
  const navigate = useNavigate()
  const catalog = useQuery(catalogQuery)
  const [query, setQuery] = useState('')
  const taken = useMemo(() => new Set(items.map((i) => i.conceptId)), [items])
  const matches = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean)
    if (!words.length) return []
    return (catalog.data?.concepts ?? [])
      .filter((c) => !taken.has(c.id))
      .filter((c) => {
        const names = normalize(
          [c.portugueseName?.name, c.latinName, c.englishName].filter(Boolean).join(' '),
        )
        return words.every((w) => names.includes(w))
      })
      .slice(0, 8)
  }, [catalog.data, query, taken])
  const create = useMutation({
    mutationFn: async (conceptId: string) =>
      unwrap(await api.POST('/api/v1/editorial/fichas', { body: { conceptId } })),
    onSuccess: (item) => navigate({ to: '/editorial/$itemId', params: { itemId: item.id } }),
  })
  return (
    <section className={ed.new} aria-label="Nova ficha">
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
        <ul className={ed.matches}>
          {matches.map((concept) => (
            <li key={concept.id}>
              <button
                type="button"
                className={ed.match}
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
      {query && matches.length === 0 && (
        <p className={css.hint}>Nenhuma estrutura sem ficha com esse nome.</p>
      )}
    </section>
  )
}
