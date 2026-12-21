import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useSearch } from '@tanstack/react-router'
import { Fragment, useState } from 'react'
import { api, type CardView, unwrap } from '../../api/client'
import { FIELD_LABELS } from '../../study/words'
import { formCss as css, FormError } from '../../ui/forms'
import { Notice, Place, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'

export type CardTab = 'CONFERIR' | 'NO_AR' | 'ARQUIVADOS'

const TABS: [CardTab, string][] = [
  ['CONFERIR', 'A conferir'],
  ['NO_AR', 'No ar'],
  ['ARQUIVADOS', 'Arquivados'],
]

const STATE_OF: Record<CardTab, CardView['state']> = {
  CONFERIR: 'RASCUNHO',
  NO_AR: 'PUBLICADO',
  ARQUIVADOS: 'ARQUIVADO',
}

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

/**
 * Cartões nascem das fichas publicadas, em rascunho. Aqui o dono confere pergunta e resposta e decide
 * o que vai para o estudo. A resposta é o texto da ficha publicada: corrigir a ficha corrige o cartão.
 */
export function CardsPage() {
  const can = useAdmin()
  const client = useQueryClient()
  const search = useSearch({ from: '/admin/cartoes' })
  const tab: CardTab = search.aba ?? 'CONFERIR'
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const cards = useQuery({
    queryKey: ['content', 'cards'],
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/content/cards')),
  })
  const refresh = () => client.invalidateQueries({ queryKey: ['content', 'cards'] })
  const generate = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/content/cards/generate')),
    onSuccess: refresh,
  })
  const publish = useMutation({
    mutationFn: async (ids: string[]) =>
      unwrap(await api.POST('/api/v1/admin/content/cards/publish', { body: { ids } })),
    onSuccess: async () => {
      setChosen(new Set())
      await refresh()
      await client.invalidateQueries({ queryKey: ['study'] })
    },
  })
  const archive = useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.POST('/api/v1/admin/content/cards/{id}/archive', { params: { path: { id } } })),
    onSuccess: async () => {
      await refresh()
      await client.invalidateQueries({ queryKey: ['study'] })
    },
  })

  if (can.loading) return <Skeleton lines={6} label="Carregando" />
  if (!can.content) {
    return (
      <Notice title="Administração">
        Sua conta não tem acesso a esta área. <Link to="/">Voltar ao início</Link>
      </Notice>
    )
  }
  const all = cards.data ?? []
  const shown = all.filter((c) => c.state === STATE_OF[tab])
  const readyHere = shown.filter((c) => c.ready)
  const toCheck = all.filter((c) => c.state === 'RASCUNHO').length
  const toggle = (id: string) =>
    setChosen((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  return (
    <div className={`${css.page} ${ad.page}`}>
      <header>
        <h1>Cartões</h1>
        <p className={ad.lead}>
          Cada campo de uma ficha publicada vira um cartão em rascunho. Confira a pergunta e a resposta; só o
          que você publicar entra no estudo.
        </p>
      </header>
      <AdminNav />

      <section className={ad.new} aria-label="Gerar cartões">
        <p>
          Fichas publicadas antes desta tela ainda não têm cartão. Ficha nova já ganha cartões em rascunho ao
          ser publicada.
        </p>
        <div className={css.actions}>
          <button
            type="button"
            className={css.secondary}
            onClick={() => generate.mutate()}
            disabled={generate.isPending}
          >
            {generate.isPending ? 'Gerando…' : 'Gerar cartões das fichas publicadas'}
          </button>
        </div>
        {generate.data && (
          <p role="status">
            {generate.data.created === 0
              ? 'Nenhum cartão novo: todas as fichas publicadas já têm os seus.'
              : `${generate.data.created} ${generate.data.created === 1 ? 'cartão novo' : 'cartões novos'} em rascunho.`}
          </p>
        )}
        <FormError message={message(generate.error)} />
      </section>

      <nav aria-label="Filtrar cartões" className={ad.tabs}>
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            to="/admin/cartoes"
            search={{ aba: key }}
            className={tab === key ? `${ad.tab} fita` : ad.tab}
            aria-current={tab === key ? 'page' : undefined}
            onClick={() => setChosen(new Set())}
          >
            {label}
            {key === 'CONFERIR' && <span className={ad.count}>{toCheck}</span>}
          </Link>
        ))}
      </nav>

      {cards.isPending && <Skeleton lines={5} label="Carregando cartões" />}
      {cards.isError && <FormError message="Não consegui carregar os cartões." />}
      {cards.data && shown.length === 0 && (
        <p className={ad.empty}>
          {tab === 'CONFERIR'
            ? 'Nada a conferir. Publique fichas em Conteúdo ou gere os cartões das que já estão no ar.'
            : 'Nenhum cartão aqui.'}
        </p>
      )}

      {tab !== 'NO_AR' && readyHere.length > 0 && (
        <div className={`${css.actions} ${ad.bulk}`}>
          <label className={ad.check}>
            <input
              type="checkbox"
              checked={readyHere.every((c) => chosen.has(c.id))}
              onChange={(e) => setChosen(e.target.checked ? new Set(readyHere.map((c) => c.id)) : new Set())}
            />
            Marcar os {readyHere.length} que podem ir ao ar
          </label>
          <button
            type="button"
            className={ui.button}
            disabled={chosen.size === 0 || publish.isPending}
            onClick={() => publish.mutate([...chosen])}
          >
            Conferi, publicar {chosen.size > 0 ? chosen.size : ''}
          </button>
        </div>
      )}
      <FormError message={message(publish.error) ?? message(archive.error)} />
      {publish.data && (
        <p role="status">
          {publish.data.published} {publish.data.published === 1 ? 'cartão publicado' : 'cartões publicados'}.
        </p>
      )}

      <ul className={ad.cards}>
        {shown.map((card) => (
          <li key={card.id} className={ad.cardRow}>
            {tab !== 'NO_AR' && (
              <input
                type="checkbox"
                aria-label={`Escolher ${card.structure.text}: ${FIELD_LABELS[card.field]}`}
                checked={chosen.has(card.id)}
                disabled={!card.ready}
                onChange={() => toggle(card.id)}
              />
            )}
            <div>
              <p className={ad.cardTitle}>
                <strong>
                  {card.structure.lang === 'pt-BR' ? (
                    card.structure.text
                  ) : (
                    <i lang={card.structure.lang}>{card.structure.text}</i>
                  )}
                </strong>{' '}
                · {card.question}
              </p>
              {card.answer ? (
                <p>{card.answer}</p>
              ) : (
                <p className={ad.warning}>
                  A ficha publicada não tem este campo. O cartão fica fora do estudo até a ficha voltar a ter.
                </p>
              )}
              <small className={ad.cardMeta}>
                {card.sources.map((s, i) => (
                  <Fragment key={`${s.sourceId}-${s.pageStart}`}>
                    {i > 0 && '; '}
                    {s.title}, <Place sourceId={s.sourceId} page={s.pageStart} end={s.pageEnd} />
                  </Fragment>
                ))}
                {card.contentRevision > 1 && ` · conteúdo mudou ${card.contentRevision - 1}×`}{' '}
                <Link to="/admin/conteudo/$itemId" params={{ itemId: card.itemId }}>
                  Abrir ficha
                </Link>
              </small>
            </div>
            {card.state === 'PUBLICADO' && (
              <button
                type="button"
                className={css.secondary}
                onClick={() => archive.mutate(card.id)}
                disabled={archive.isPending}
              >
                Tirar do estudo
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
