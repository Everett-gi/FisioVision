import { useMutation, useQuery } from '@tanstack/react-query'
import { ChartColumn, Clock, Play } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import {
  type AttemptMode,
  type AttemptSummary,
  api,
  catalogQuery,
  type QuizOverview,
  type QuizSearch,
  quizOverviewQuery,
  regionsQuery,
  unwrap,
} from '../api/client'
import { displayName } from '../lab/anatomy'
import { Link, useNavigate, useSearch } from '../nav'
import css from '../study/Study.module.css'
import { Choice, NeedsAccount } from '../study/StudyPage'
import { FormError, formCss } from '../ui/forms'
import { Notice, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import q from './Quiz.module.css'
import {
  DIFFICULTIES,
  DIFFICULTY_LABELS,
  MODE_LABELS,
  score,
  TYPE_LABELS,
  TYPES,
  WHOLE_BODY,
  when,
} from './words'

export function QuizPage() {
  return (
    <NeedsAccount>
      <Hub />
    </NeedsAccount>
  )
}

function Hub() {
  const search = useSearch('/questoes')
  const overview = useQuery(quizOverviewQuery(search))
  return (
    <div className={css.hub}>
      <header className={css.header}>
        <div>
          <h1>Questões</h1>
          <p className={css.lead}>
            Prática rápida com as questões publicadas, ou o simulado montado pelo dono do app. Toda questão
            cita a fonte e a página da resposta.
          </p>
        </div>
        <Link to="/questoes/desempenho" className={css.quietLink}>
          <ChartColumn size={18} aria-hidden="true" /> Seu desempenho
        </Link>
      </header>
      {overview.isPending && <Skeleton lines={6} label="Carregando as questões" />}
      {overview.isError && (
        <Notice title="Não consegui carregar as questões" retry={() => void overview.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {overview.data && <Content overview={overview.data} search={search} />}
    </div>
  )
}

function Content({ overview, search }: { overview: QuizOverview; search: QuizSearch }) {
  if (overview.bank === 0 && overview.open.length === 0 && overview.recent.length === 0) {
    return (
      <p className={css.empty}>
        Ainda não há questões publicadas. Elas aparecem aqui quando o conteúdo for conferido e publicado.
      </p>
    )
  }
  return (
    <div className={css.columns}>
      <div className={css.side}>
        {overview.open.length > 0 && <Open attempts={overview.open} />}
        <Practice overview={overview} search={search} />
      </div>
      <div className={css.side}>
        {overview.quizzes.length > 0 && <Quizzes overview={overview} />}
        {overview.recent.length > 0 && <Recent attempts={overview.recent} />}
      </div>
    </div>
  )
}

function Open({ attempts }: { attempts: AttemptSummary[] }) {
  return (
    <section aria-labelledby="andamento">
      <h2 id="andamento">Em andamento</h2>
      <ul className={q.attempts}>
        {attempts.map((a) => (
          <li key={a.id}>
            <span>
              <strong>{a.title}</strong> · {MODE_LABELS[a.mode]} · {a.answered} de {a.total} respondidas
              {a.deadlineAt && ` · termina às ${when(a.deadlineAt).split(' ')[1]}`}
            </span>
            <Link to="/questoes/tentativa/:attemptId" params={{ attemptId: a.id }} className={ui.button}>
              Continuar
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

function Practice({ overview, search }: { overview: QuizOverview; search: QuizSearch }) {
  const navigate = useNavigate()
  const [count, setCount] = useState(10)
  const [mode, setMode] = useState<AttemptMode>('ESTUDO')
  const [timed, setTimed] = useState(false)
  const [minutes, setMinutes] = useState(15)
  const [onlyMissed, setOnlyMissed] = useState(false)
  const start = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/quiz/attempts', {
          body: {
            id: crypto.randomUUID(),
            mode,
            regionId: search.regiao,
            topicId: search.tema,
            type: search.tipo,
            difficulty: search.dificuldade,
            conceptId: search.estrutura,
            count,
            timeLimitMin: timed ? minutes : undefined,
            onlyMissed,
          },
        }),
      ),
    onSuccess: (attempt) =>
      navigate({ to: '/questoes/tentativa/:attemptId', params: { attemptId: attempt.id } }),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    start.mutate()
  }
  const pool = onlyMissed ? overview.missed : overview.available

  return (
    <section className={css.block} aria-labelledby="pratica">
      <h2 id="pratica">Prática rápida</h2>
      <Filters search={search} />
      <form className={q.practice} onSubmit={submit}>
        <fieldset className={css.choices}>
          <legend>Correção</legend>
          <Choice pressed={mode === 'ESTUDO'} onClick={() => setMode('ESTUDO')}>
            Na hora, a cada questão
          </Choice>
          <Choice pressed={mode === 'PROVA'} onClick={() => setMode('PROVA')}>
            No fim, como prova
          </Choice>
        </fieldset>
        <div className={q.row}>
          <label className={formCss.field}>
            <span>Quantas questões</span>
            <input
              type="number"
              min={1}
              max={50}
              value={count}
              onChange={(e) => setCount(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
            />
          </label>
          <label className={q.check}>
            <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} />
            Com tempo
          </label>
          {timed && (
            <label className={formCss.field}>
              <span>Minutos</span>
              <input
                type="number"
                min={1}
                max={240}
                value={minutes}
                onChange={(e) => setMinutes(Math.min(240, Math.max(1, Number(e.target.value) || 1)))}
              />
            </label>
          )}
        </div>
        <label className={q.check}>
          <input
            type="checkbox"
            checked={onlyMissed}
            onChange={(e) => setOnlyMissed(e.target.checked)}
            disabled={overview.missed === 0}
          />
          Só as que errei da última vez ({overview.missed})
        </label>
        <p className={css.hint} aria-live="polite">
          {pool === 0
            ? 'Nenhuma questão com esses filtros.'
            : `${pool} ${pool === 1 ? 'questão disponível' : 'questões disponíveis'}. As que você ainda não viu vêm primeiro.`}
        </p>
        <FormError message={start.error instanceof Error ? start.error.message : undefined} />
        <button
          type="submit"
          className={`${ui.button} ${css.start}`}
          disabled={pool === 0 || start.isPending}
        >
          <Play size={18} aria-hidden="true" /> {start.isPending ? 'Montando…' : 'Começar'}
        </button>
      </form>
    </section>
  )
}

function Filters({ search }: { search: QuizSearch }) {
  const navigate = useNavigate()
  const regions = useQuery(regionsQuery)
  const set = (change: Partial<QuizSearch>) =>
    void navigate({ to: '/questoes', search: { ...search, ...change }, replace: true })
  const topics = (regions.data ?? []).filter((r) => r.id === search.regiao).flatMap((r) => r.children)
  const catalog = useQuery({ ...catalogQuery, enabled: Boolean(search.estrutura) })
  const concept = catalog.data?.concepts.find((c) => c.id === search.estrutura)
  return (
    <div className={css.filters}>
      {search.estrutura && (
        <p>
          Só questões sobre <strong>{concept ? displayName(concept).text : 'uma estrutura'}</strong>.{' '}
          <button type="button" className={ui.inline} onClick={() => set({ estrutura: undefined })}>
            Ver todas
          </button>
        </p>
      )}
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
          >
            {region.name}
          </Choice>
        ))}
        <Choice
          pressed={search.regiao === WHOLE_BODY.id}
          onClick={() => set({ regiao: WHOLE_BODY.id, tema: undefined })}
        >
          {WHOLE_BODY.name}
        </Choice>
      </fieldset>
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
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className={q.row}>
        <label className={formCss.field}>
          <span>Tipo de questão</span>
          <select
            className={css.select}
            value={search.tipo ?? ''}
            onChange={(e) => set({ tipo: (e.target.value || undefined) as QuizSearch['tipo'] })}
          >
            <option value="">Todos</option>
            {TYPES.map((t) => (
              <option key={t} value={t}>
                {TYPE_LABELS[t]}
              </option>
            ))}
          </select>
        </label>
        <label className={formCss.field}>
          <span>Dificuldade</span>
          <select
            className={css.select}
            value={search.dificuldade ?? ''}
            onChange={(e) => set({ dificuldade: (e.target.value || undefined) as QuizSearch['dificuldade'] })}
          >
            <option value="">Todas</option>
            {DIFFICULTIES.map((d) => (
              <option key={d} value={d}>
                {DIFFICULTY_LABELS[d]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  )
}

function Quizzes({ overview }: { overview: QuizOverview }) {
  const navigate = useNavigate()
  const start = useMutation({
    mutationFn: async (quizId: string) =>
      unwrap(await api.POST('/api/v1/quiz/attempts', { body: { id: crypto.randomUUID(), quizId } })),
    onSuccess: (attempt) =>
      navigate({ to: '/questoes/tentativa/:attemptId', params: { attemptId: attempt.id } }),
  })
  return (
    <section aria-labelledby="simulados">
      <h2 id="simulados">Simulados</h2>
      <p className={css.hint}>Em modo prova: a correção aparece quando você finalizar.</p>
      <ul className={q.quizzes}>
        {overview.quizzes.map((quiz) => (
          <li key={quiz.id}>
            <h3>{quiz.title}</h3>
            {quiz.description && <p>{quiz.description}</p>}
            <p className={css.hint}>
              {quiz.questions} {quiz.questions === 1 ? 'questão' : 'questões'}
              {quiz.timeLimitMin && (
                <>
                  {' · '}
                  <Clock size={14} aria-hidden="true" /> {quiz.timeLimitMin} minutos
                </>
              )}
            </p>
            <button
              type="button"
              className={formCss.secondary}
              onClick={() => start.mutate(quiz.id)}
              disabled={start.isPending}
            >
              Começar simulado
            </button>
          </li>
        ))}
      </ul>
      <FormError message={start.error instanceof Error ? start.error.message : undefined} />
    </section>
  )
}

function Recent({ attempts }: { attempts: AttemptSummary[] }) {
  return (
    <section aria-labelledby="ultimas">
      <h2 id="ultimas">Últimas tentativas</h2>
      <ul className={q.attempts}>
        {attempts.map((a) => (
          <li key={a.id}>
            <span>
              <strong>{a.title}</strong> · {a.finishedAt && when(a.finishedAt)} ·{' '}
              {score(a.correct ?? 0, a.total)}
              {a.finishReason === 'TEMPO' && ' · tempo esgotado'}
            </span>
            <Link to="/questoes/tentativa/:attemptId" params={{ attemptId: a.id }}>
              Ver correção
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
