import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BookOpenText, ChartColumn, Play } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import {
  api,
  type CardField,
  meQuery,
  overviewQuery,
  regionsQuery,
  type StudyOverview,
  type StudySearch,
  unwrap,
} from '../api/client'
import { SYSTEMS } from '../lab/systems'
import { Link, useNavigate, useSearch } from '../nav'
import { FormError, formCss } from '../ui/forms'
import { Notice, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import css from './Study.module.css'
import { clock, FIELD_LABELS, FIELDS } from './words'

/** Visitante vê o convite para entrar; quem tem conta segue. */
export function NeedsAccount(props: { children: React.ReactNode; why?: string }) {
  const { children, why = 'O progresso de cada cartão é guardado na sua conta.' } = props
  const me = useQuery(meQuery)
  if (me.isPending) return <Skeleton lines={5} label="Carregando" />
  if (!me.data) {
    return (
      <Notice title="Entre para estudar">
        {why}{' '}
        <Link to="/entrar" search={{}}>
          Entrar
        </Link>{' '}
        ou <Link to="/cadastrar">criar conta</Link>.
      </Notice>
    )
  }
  return children
}

export function StudyPage() {
  const { regiao } = useSearch('/estudar')
  return (
    <div className={css.hub}>
      <NeedsAccount>
        <Overview />
      </NeedsAccount>
      <section className={css.reading} aria-labelledby="leitura">
        <div>
          <h2 id="leitura">Só quer ler?</h2>
          <p>
            Os cartões de leitura trazem origem, inserção, ação e inervação de uma vez, sem pergunta e sem
            nota.
          </p>
        </div>
        <Link to="/estudar/leitura" search={{ regiao }} className={formCss.secondary}>
          <BookOpenText size={18} aria-hidden="true" /> Abrir cartões de leitura
        </Link>
      </section>
    </div>
  )
}

function Overview() {
  const search = useSearch('/estudar')
  const overview = useQuery(overviewQuery(search))

  return (
    <div className={css.hub}>
      <header className={css.header}>
        <div>
          <h1>Estudar</h1>
          <p className={css.lead}>
            Cada cartão volta quando você está perto de esquecer. A data sai de um cálculo aberto, o FSRS, a
            partir de como você respondeu antes.
          </p>
        </div>
        <Link to="/estudar/progresso" className={css.quietLink}>
          <ChartColumn size={18} aria-hidden="true" /> Seu progresso
        </Link>
      </header>

      {overview.isPending && <Skeleton lines={6} label="Carregando os cartões de hoje" />}
      {overview.isError && (
        <Notice title="Não consegui carregar os cartões" retry={() => void overview.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {overview.data && <Today overview={overview.data} search={search} />}
    </div>
  )
}

function Today({ overview, search }: { overview: StudyOverview; search: StudySearch }) {
  const { counts } = overview
  const due = counts.learning + counts.review + counts.new
  const filtered = Boolean(search.regiao || search.sistema || search.tema || search.tipo)

  return (
    <div className={css.columns}>
      {overview.total === 0 ? (
        <p className={css.empty}>
          {filtered
            ? 'Nenhum cartão publicado com esse filtro. Tire um filtro para ver os outros.'
            : 'Ainda não há cartões publicados. Eles aparecem aqui quando o conteúdo for conferido e publicado.'}
        </p>
      ) : (
        <section className={css.today} aria-labelledby="hoje">
          <h2 id="hoje">Hoje</h2>
          <dl className={css.counts}>
            <div>
              <dt>Aprendendo</dt>
              <dd>{counts.learning}</dd>
            </div>
            <div>
              <dt>Revisões</dt>
              <dd>{counts.review}</dd>
            </div>
            <div>
              <dt>Novos</dt>
              <dd>{counts.new}</dd>
            </div>
          </dl>
          {due > 0 ? (
            <Link to="/estudar/sessao" search={search} className={`${ui.button} ${css.start}`}>
              <Play size={18} aria-hidden="true" /> Começar
            </Link>
          ) : (
            <p className={css.done}>
              {overview.nextAt
                ? `Por agora acabou. Um cartão em aprendizado volta às ${clock(overview.nextAt)}.`
                : overview.answeredToday > 0
                  ? 'Acabou por hoje. Amanhã tem mais.'
                  : 'Nada vence hoje com esse filtro.'}
            </p>
          )}
          <p className={css.hint}>
            {overview.seen} de {overview.total} cartões já começados. Hoje: {overview.answeredToday}{' '}
            {overview.answeredToday === 1 ? 'resposta' : 'respostas'}, {overview.newToday} de{' '}
            {overview.settings.newPerDay} novos.
          </p>
        </section>
      )}

      <div className={`${css.side} ${css.choosing}`}>
        <Filters overview={overview} search={search} />
        <Limits overview={overview} />
      </div>
      {overview.total > 0 && <Forecast overview={overview} />}
    </div>
  )
}

function Filters({ overview, search }: { overview: StudyOverview; search: StudySearch }) {
  const navigate = useNavigate()
  const regions = useQuery(regionsQuery)
  const set = (change: Partial<StudySearch>) =>
    void navigate({ to: '/estudar', search: { ...search, ...change }, replace: true })
  const regionCount = new Map(overview.options.regions.map((o) => [o.id, o.cards]))
  const systemCount = new Map(overview.options.systems.map((o) => [o.id, o.cards]))
  const topicCount = new Map(overview.options.topics.map((o) => [o.id, o.cards]))
  const topics = (regions.data ?? [])
    .filter((r) => !search.regiao || r.id === search.regiao)
    .flatMap((r) => r.children)
    .filter((t) => topicCount.has(t.id))

  return (
    <section className={css.filters} aria-label="Filtrar cartões">
      <fieldset className={css.choices}>
        <legend>Região</legend>
        <Choice pressed={!search.regiao} onClick={() => set({ regiao: undefined, tema: undefined })}>
          Todas
        </Choice>
        {(regions.data ?? []).map((region) => (
          <Choice
            key={region.id}
            pressed={search.regiao === region.id}
            onClick={() => set({ regiao: region.id, tema: undefined })}
            disabled={!regionCount.has(region.id)}
          >
            {region.name} <small>{regionCount.get(region.id) ?? 0}</small>
          </Choice>
        ))}
      </fieldset>
      {systemCount.size > 1 && (
        <label className={formCss.field}>
          <span>Sistema</span>
          <select
            className={css.select}
            value={search.sistema ?? ''}
            // O tipo de cartão muda de sistema para sistema: "o que irriga" não existe em músculo.
            onChange={(e) => set({ sistema: e.target.value || undefined, tipo: undefined })}
          >
            <option value="">Todos</option>
            {SYSTEMS.filter((s) => systemCount.has(s.id)).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name} ({systemCount.get(s.id)})
              </option>
            ))}
          </select>
        </label>
      )}
      {topics.length > 0 && (
        <label className={formCss.field}>
          <span>Assunto</span>
          <select
            className={css.select}
            value={search.tema ?? ''}
            onChange={(e) => set({ tema: e.target.value || undefined })}
          >
            <option value="">Todos</option>
            {topics.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} ({topicCount.get(t.id)})
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className={css.choices}>
        <legend>Tipo de cartão</legend>
        <Choice pressed={!search.tipo} onClick={() => set({ tipo: undefined })}>
          Todos
        </Choice>
        {FIELDS.filter((f) => overview.options.fields.some((o) => o.field === f)).map((field: CardField) => (
          <Choice key={field} pressed={search.tipo === field} onClick={() => set({ tipo: field })}>
            {FIELD_LABELS[field]}
          </Choice>
        ))}
      </fieldset>
    </section>
  )
}

export function Choice(props: {
  pressed: boolean
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      className={ui.chip}
      aria-pressed={props.pressed}
      onClick={props.onClick}
      disabled={props.disabled}
    >
      {props.children}
    </button>
  )
}

const weekday = (day: string, index: number) =>
  index === 0
    ? 'Hoje'
    : index === 1
      ? 'Amanhã'
      : new Date(`${day}T12:00:00`).toLocaleDateString('pt-BR', { weekday: 'short', day: 'numeric' })

/** Próximos 7 dias em lista: cada linha tem o número escrito, a barra só ajuda a comparar. */
function Forecast({ overview }: { overview: StudyOverview }) {
  const max = Math.max(1, ...overview.forecast.map((d) => d.cards))
  return (
    <section aria-labelledby="proximos" className={css.forecast}>
      <h2 id="proximos">Revisões dos próximos dias</h2>
      <ul>
        {overview.forecast.map((d, i) => (
          <li key={d.day}>
            <span>{weekday(d.day, i)}</span>
            <span className={css.bar} aria-hidden="true">
              <span style={{ inlineSize: `${(d.cards / max) * 100}%` }} />
            </span>
            <span>{d.cards}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Limits({ overview }: { overview: StudyOverview }) {
  const client = useQueryClient()
  const [newPerDay, setNew] = useState(overview.settings.newPerDay)
  const [reviewsPerDay, setReviews] = useState(overview.settings.reviewsPerDay)
  const save = useMutation({
    mutationFn: async () =>
      unwrap(await api.PUT('/api/v1/study/settings', { body: { newPerDay, reviewsPerDay } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['study'] }),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    save.mutate()
  }
  const changed =
    newPerDay !== overview.settings.newPerDay || reviewsPerDay !== overview.settings.reviewsPerDay
  return (
    <details className={css.limits}>
      <summary>Limites por dia</summary>
      <form onSubmit={submit} className={css.limitsForm}>
        <label className={formCss.field}>
          <span>Cartões novos por dia</span>
          <input
            type="number"
            min={0}
            max={200}
            value={newPerDay}
            onChange={(e) => setNew(Number(e.target.value))}
          />
        </label>
        <label className={formCss.field}>
          <span>Revisões por dia, no máximo</span>
          <input
            type="number"
            min={10}
            max={2000}
            value={reviewsPerDay}
            onChange={(e) => setReviews(Number(e.target.value))}
          />
        </label>
        <p className={css.hint}>
          O dia de estudo vira às 4h no fuso escolhido em{' '}
          <Link to="/conta" search={{}}>
            Minha conta
          </Link>
          .
        </p>
        <FormError message={save.error instanceof Error ? save.error.message : undefined} />
        <button type="submit" className={formCss.secondary} disabled={!changed || save.isPending}>
          {save.isSuccess && !changed ? 'Salvo' : 'Salvar limites'}
        </button>
      </form>
    </details>
  )
}
