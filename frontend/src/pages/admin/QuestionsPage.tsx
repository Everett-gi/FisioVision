import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { useState } from 'react'
import { api, type QuestionSummary, type QuestionType, unwrap } from '../../api/client'
import { TYPE_LABELS, TYPES } from '../../quiz/words'
import { formCss as css, FormError } from '../../ui/forms'
import { Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'

export type QuestionTab = 'CONFERIR' | 'NO_AR' | 'ARQUIVADAS'

const TABS: [QuestionTab, string][] = [
  ['CONFERIR', 'A conferir'],
  ['NO_AR', 'No ar'],
  ['ARQUIVADAS', 'Arquivadas'],
]

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

const inTab = (question: QuestionSummary, tab: QuestionTab) =>
  tab === 'CONFERIR'
    ? !question.archived && question.state === 'RASCUNHO'
    : tab === 'NO_AR'
      ? !question.archived && question.publishedNumber !== null && question.publishedNumber !== undefined
      : question.archived

export const questionsKey = ['content', 'questions']

/**
 * Banco de questões. Questão nova nasce em rascunho, escrita aqui ou gerada das fichas publicadas, e só
 * entra nas práticas depois que o dono confere e publica.
 */
export function QuestionsPage() {
  const can = useAdmin()
  const client = useQueryClient()
  const navigate = useNavigate()
  const search = useSearch({ from: '/admin/questoes' })
  const tab: QuestionTab = search.aba ?? 'CONFERIR'
  const [chosen, setChosen] = useState<Set<string>>(new Set())
  const [type, setType] = useState<QuestionType>('ESCOLHA_UNICA')
  const questions = useQuery({
    queryKey: questionsKey,
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/questions')),
  })
  const refresh = () => client.invalidateQueries({ queryKey: questionsKey })
  const create = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/questions', { body: { type } })),
    onSuccess: (question) =>
      navigate({ to: '/admin/questoes/$questionId', params: { questionId: question.id } }),
  })
  const generate = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/questions/generate')),
    onSuccess: refresh,
  })
  const publish = useMutation({
    mutationFn: async (ids: string[]) =>
      unwrap(await api.POST('/api/v1/admin/questions/publish', { body: { ids } })),
    onSuccess: async () => {
      setChosen(new Set())
      await refresh()
      await client.invalidateQueries({ queryKey: ['quiz'] })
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
  const all = questions.data ?? []
  const shown = all.filter((x) => inTab(x, tab))
  const ready = shown.filter((x) => x.ready)
  const toCheck = all.filter((x) => inTab(x, 'CONFERIR')).length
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
        <h1>Questões</h1>
        <p className={ad.lead}>
          Toda questão cita fonte e página. Só o que você publicar entra nas práticas e nos simulados; a
          versão publicada não muda, e editar cria versão nova.
        </p>
      </header>
      <AdminNav />

      <section className={ad.new} aria-label="Nova questão">
        <div className={ad.newRow}>
          <label className={css.field}>
            <span>Tipo da questão nova</span>
            <select value={type} onChange={(e) => setType(e.target.value as QuestionType)}>
              {TYPES.map((t) => (
                <option key={t} value={t}>
                  {TYPE_LABELS[t]}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={ui.button}
            onClick={() => create.mutate()}
            disabled={create.isPending}
          >
            Escrever questão
          </button>
        </div>
        <p className={css.hint}>
          Ou gere rascunhos das fichas publicadas: a certa é o campo da estrutura, as erradas são o mesmo
          campo de outras estruturas. Confira cada uma antes de publicar.
        </p>
        <div className={css.actions}>
          <button
            type="button"
            className={css.secondary}
            onClick={() => generate.mutate()}
            disabled={generate.isPending}
          >
            {generate.isPending ? 'Gerando…' : 'Gerar questões das fichas publicadas'}
          </button>
        </div>
        {generate.data && (
          <p role="status">
            {generate.data.created === 0
              ? 'Nenhuma questão nova.'
              : `${generate.data.created} ${generate.data.created === 1 ? 'questão nova' : 'questões novas'} em rascunho.`}
            {generate.data.withoutAlternatives > 0 &&
              ` ${generate.data.withoutAlternatives} ficaram de fora: faltam fichas publicadas com o mesmo campo para servir de alternativa errada.`}
          </p>
        )}
        <FormError message={message(create.error) ?? message(generate.error)} />
      </section>

      <nav aria-label="Filtrar questões" className={ad.tabs}>
        {TABS.map(([key, label]) => (
          <Link
            key={key}
            to="/admin/questoes"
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

      {questions.isPending && <Skeleton lines={5} label="Carregando questões" />}
      {questions.isError && <FormError message="Não consegui carregar as questões." />}
      {questions.data && shown.length === 0 && (
        <p className={ad.empty}>{tab === 'CONFERIR' ? 'Nada a conferir.' : 'Nenhuma questão aqui.'}</p>
      )}

      {tab === 'CONFERIR' && ready.length > 0 && (
        <div className={`${css.actions} ${ad.bulk}`}>
          <label className={ad.check}>
            <input
              type="checkbox"
              checked={ready.every((x) => chosen.has(x.id))}
              onChange={(e) => setChosen(e.target.checked ? new Set(ready.map((x) => x.id)) : new Set())}
            />
            Marcar as {ready.length} que podem ir ao ar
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
      <FormError message={message(publish.error)} />
      {publish.data && (
        <p role="status">
          {publish.data.published}{' '}
          {publish.data.published === 1 ? 'questão publicada' : 'questões publicadas'}.
        </p>
      )}

      <ul className={ad.cards}>
        {shown.map((question) => (
          <li key={question.id} className={ad.cardRow}>
            {tab === 'CONFERIR' && (
              <input
                type="checkbox"
                aria-label={`Escolher: ${question.stem}`}
                checked={chosen.has(question.id)}
                disabled={!question.ready}
                onChange={() => toggle(question.id)}
              />
            )}
            <div>
              <p className={ad.cardTitle}>
                <Link to="/admin/questoes/$questionId" params={{ questionId: question.id }}>
                  {question.stem || 'Questão sem enunciado'}
                </Link>
              </p>
              <small className={ad.cardMeta}>
                {TYPE_LABELS[question.type]}
                {question.structure && (
                  <>
                    {' · '}
                    {question.structure.lang === 'pt-BR' ? (
                      question.structure.text
                    ) : (
                      <i lang={question.structure.lang}>{question.structure.text}</i>
                    )}
                  </>
                )}
                {question.origin === 'FICHA' && ' · gerada da ficha'}
                {` · versão ${question.number}`}
                {question.publishedNumber &&
                  question.state === 'RASCUNHO' &&
                  ` · versão ${question.publishedNumber} no ar`}
                {question.state === 'RASCUNHO' && !question.ready && ' · falta completar'}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
