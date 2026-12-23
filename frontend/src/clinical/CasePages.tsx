import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import {
  ApiError,
  api,
  type CaseIntro,
  type ClinicalExtras,
  caseQuery,
  casesQuery,
  type RunStep,
  type RunView,
  regionsQuery,
  runQuery,
  unwrap,
} from '../api/client'
import m from '../maps/Maps.module.css'
import { Link, useNavigate, useParams } from '../nav'
import q from '../quiz/Quiz.module.css'
import { letter, when } from '../quiz/words'
import { NeedsAccount } from '../study/StudyPage'
import { FormError, formCss } from '../ui/forms'
import { Notice, PageTitle, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import css from './Clinical.module.css'
import { CitedList, EducationalNotice, Refs, Related, ReviewSealView, Structures } from './parts'
import { ORIGIN_LABELS, RATING_LABELS, RATING_RUBRIC, RATINGS, STAGE_LABELS, size, tallyWords } from './words'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const missing = (error: unknown) => error instanceof ApiError && error.status === 404
const WHY = 'O caminho que você faz em cada caso é guardado na sua conta.'

export function CasesPage() {
  return (
    <NeedsAccount why={WHY}>
      <CaseList />
    </NeedsAccount>
  )
}

function CaseList() {
  const cases = useQuery(casesQuery)
  const regions = useQuery(regionsQuery)
  const regionName = (id?: string | null) => regions.data?.find((r) => r.id === id)?.name
  return (
    <div className={m.page}>
      <header>
        <h1>Casos clínicos</h1>
        <p className={m.lead}>
          Simulações para treinar o raciocínio: a história aparece aos poucos, você decide, e cada escolha é
          comentada com a fonte e a página. Nenhum caso é de uma pessoa que você vai atender.
        </p>
      </header>
      {cases.isPending && <Skeleton lines={6} label="Carregando os casos" />}
      {cases.isError && (
        <Notice title="Não consegui carregar os casos" retry={() => void cases.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {cases.data?.length === 0 && (
        <p className={m.lead}>
          Ainda não há casos no ar. Um caso só aparece aqui depois de conferido com as fontes.
        </p>
      )}
      <ul className={m.cards}>
        {(cases.data ?? []).map((c) => (
          <li key={c.id}>
            <h2>
              <Link to="/casos/:caseId" params={{ caseId: c.id }}>
                {c.title}
              </Link>
            </h2>
            <p className={m.lead}>
              {ORIGIN_LABELS[c.origin]} · {size(c.steps, c.decisions)}
              {regionName(c.regionId) && ` · ${regionName(c.regionId)}`}
            </p>
            {c.summary && <p>{c.summary}</p>}
            {c.openRunId ? (
              <p>
                <Link to="/casos/percurso/:runId" params={{ runId: c.openRunId }}>
                  Continuar de onde parou
                </Link>
              </p>
            ) : (
              c.finishedRuns > 0 && (
                <p className={m.lead}>
                  Feito {c.finishedRuns} {c.finishedRuns === 1 ? 'vez' : 'vezes'}
                </p>
              )
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CasePage() {
  return (
    <NeedsAccount why={WHY}>
      <CaseLoader />
    </NeedsAccount>
  )
}

function CaseLoader() {
  const { caseId } = useParams('/casos/:caseId')
  const intro = useQuery(caseQuery(caseId))
  if (intro.isPending) return <Skeleton lines={8} label="Carregando o caso" />
  if (intro.isError) {
    return (
      <Notice title={missing(intro.error) ? 'Este caso não está no ar' : 'Não consegui carregar o caso'}>
        <Link to="/casos">Voltar aos casos</Link>
      </Notice>
    )
  }
  return <Intro intro={intro.data} />
}

function Intro({ intro }: { intro: CaseIntro }) {
  const open = intro.runs.find((r) => !r.finishedAt)
  const start = useStart(intro.id)
  return (
    <div className={css.page}>
      <header>
        <p>
          <Link to="/casos">Casos clínicos</Link>
        </p>
        <PageTitle>{intro.title}</PageTitle>
        {intro.summary && <p className={css.lead}>{intro.summary}</p>}
      </header>
      <EducationalNotice text={intro.notice} />
      <dl className={css.facts}>
        {intro.objective && (
          <div>
            <dt>Para treinar</dt>
            <dd>{intro.objective}</dd>
          </div>
        )}
        <div>
          <dt>Origem</dt>
          <dd>
            {ORIGIN_LABELS[intro.origin]} <Refs refs={intro.originRefs} />
          </dd>
        </div>
        <div>
          <dt>Tamanho</dt>
          <dd>{size(intro.steps, intro.decisions)}</dd>
        </div>
      </dl>
      <div className={formCss.actions}>
        {open && (
          <Link to="/casos/percurso/:runId" params={{ runId: open.id }} className={ui.button}>
            Continuar de onde parou
          </Link>
        )}
        <button
          type="button"
          className={open ? formCss.secondary : ui.button}
          onClick={() => start.mutate()}
          disabled={start.isPending}
        >
          {intro.runs.length > 0 ? 'Começar de novo' : 'Começar o caso'}
        </button>
      </div>
      <FormError message={message(start.error)} />
      {intro.runs.length > 0 && (
        <section aria-labelledby="percursos">
          <h2 id="percursos">Seus percursos</h2>
          <ul className={css.runs}>
            {intro.runs.map((r) => (
              <li key={r.id}>
                <Link to="/casos/percurso/:runId" params={{ runId: r.id }}>
                  {when(r.startedAt)}
                </Link>
                <span>
                  {r.finishedAt ? tallyWords(r.tally) : 'em andamento'}
                  {r.number !== intro.number && ` · versão ${r.number}, anterior à de agora`}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <ReviewSealView review={intro.review} number={intro.number} />
    </div>
  )
}

function useStart(caseId: string) {
  const navigate = useNavigate()
  const client = useQueryClient()
  return useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/cases/{id}/runs', {
          params: { path: { id: caseId } },
          body: { id: crypto.randomUUID() },
        }),
      ),
    onSuccess: async (run) => {
      client.setQueryData(runQuery(run.id).queryKey, run)
      await client.invalidateQueries({ queryKey: caseQuery(caseId).queryKey })
      await client.invalidateQueries({ queryKey: casesQuery.queryKey, exact: true })
      await navigate({ to: '/casos/percurso/:runId', params: { runId: run.id } })
    },
  })
}

export function RunPage() {
  return (
    <NeedsAccount why={WHY}>
      <RunLoader />
    </NeedsAccount>
  )
}

function RunLoader() {
  const { runId } = useParams('/casos/percurso/:runId')
  const run = useQuery(runQuery(runId))
  if (run.isPending) return <Skeleton lines={8} label="Carregando o caso" />
  if (run.isError) {
    return (
      <Notice title={missing(run.error) ? 'Percurso não encontrado' : 'Não consegui carregar o caso'}>
        {missing(run.error)
          ? 'Ele pode ser de outra conta.'
          : 'Confira sua conexão. O que você decidiu está guardado.'}{' '}
        <Link to="/casos">Voltar aos casos</Link>
      </Notice>
    )
  }
  return <Run key={run.data.id} run={run.data} />
}

/** As etapas já vencidas, com a decisão e o comentário, e a atual. A próxima só chega depois da resposta. */
function Run({ run }: { run: RunView }) {
  const client = useQueryClient()
  const start = useStart(run.caseId)
  // Depois de decidir, o foco vai para o comentário; depois de só ler, para a etapa que se abriu.
  const [focus, setFocus] = useState<string>()
  const answer = useMutation({
    mutationFn: async ({ step, choices }: { step: RunStep; choices: string[] }) =>
      unwrap(
        await api.PUT('/api/v1/cases/runs/{runId}/steps/{stepId}', {
          params: { path: { runId: run.id, stepId: step.id } },
          body: { choices },
        }),
      ),
    onSuccess: async (view, { step }) => {
      client.setQueryData(runQuery(run.id).queryKey, view)
      const next = view.steps[step.position]
      setFocus(step.decision ? `comentario-${step.id}` : next ? `titulo-${next.id}` : 'fim')
      await client.invalidateQueries({ queryKey: caseQuery(run.caseId).queryKey })
      await client.invalidateQueries({ queryKey: casesQuery.queryKey, exact: true })
    },
  })
  useEffect(() => {
    if (focus) document.getElementById(focus)?.focus()
  }, [focus])
  const done = Boolean(run.finishedAt)
  return (
    <div className={css.page}>
      <header>
        <p>
          <Link to="/casos/:caseId" params={{ caseId: run.caseId }}>
            {done ? 'Voltar ao caso' : 'Sair (fica guardado)'}
          </Link>
        </p>
        <PageTitle>{run.title}</PageTitle>
        <p className={css.lead} aria-live="polite">
          {done ? 'Caso terminado' : `Etapa ${run.steps.length} de ${run.totalSteps}`} ·{' '}
          {ORIGIN_LABELS[run.origin]} <Refs refs={run.originRefs} />
        </p>
      </header>
      <EducationalNotice text={run.notice} />
      <Rubric />
      <ol className={css.steps}>
        {run.steps.map((step) => (
          <li key={step.id}>
            <StepCard
              step={step}
              extras={run.extras}
              busy={answer.isPending}
              onAnswer={step.answeredAt ? undefined : (choices) => answer.mutate({ step, choices })}
            />
          </li>
        ))}
      </ol>
      <FormError message={message(answer.error)} />
      {done && (
        <>
          <section className={css.block} aria-labelledby="fim">
            <h2 id="fim" tabIndex={-1}>
              O que você decidiu
            </h2>
            <p>
              Suas escolhas: {tallyWords(run.tally)}. Não é nota: volte às etapas acima e leia o comentário de
              cada uma.
            </p>
            {run.closing.length > 0 && (
              <>
                <h3>O que fica deste caso</h3>
                <CitedList items={run.closing} />
              </>
            )}
            <button
              type="button"
              className={formCss.secondary}
              onClick={() => start.mutate()}
              disabled={start.isPending}
            >
              Fazer de novo
            </button>
            <FormError message={message(start.error)} />
          </section>
          <Related extras={run.extras} />
        </>
      )}
      <ReviewSealView review={run.review} number={run.number} />
    </div>
  )
}

export function Rubric() {
  return (
    <details className={css.rubric}>
      <summary>Como as escolhas são avaliadas</summary>
      <ul>
        {RATINGS.map((r) => (
          <li key={r}>
            <strong>{RATING_LABELS[r]}:</strong> {RATING_RUBRIC[r]}
          </li>
        ))}
      </ul>
    </details>
  )
}

export function StepCard(props: {
  step: RunStep
  extras?: ClinicalExtras
  busy?: boolean
  onAnswer?: (choices: string[]) => void
}) {
  const { step, extras, busy = false, onAnswer } = props
  const { decision } = step
  return (
    <article className={css.step} aria-labelledby={`titulo-${step.id}`}>
      <div>
        <p className={css.kind}>
          Etapa {step.position}
          {step.title && ` · ${STAGE_LABELS[step.stage]}`}
        </p>
        <h2 id={`titulo-${step.id}`} tabIndex={-1}>
          {step.title ?? STAGE_LABELS[step.stage]}
        </h2>
      </div>
      {step.facts.length > 0 && (
        <ul className={css.cited}>
          {step.facts.map((fact, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa da versão
            <li key={i}>
              {fact.text}{' '}
              {fact.invented ? (
                <small className={css.invented}>(dado fictício)</small>
              ) : (
                <Refs refs={fact.refs} />
              )}
            </li>
          ))}
        </ul>
      )}
      <Structures ids={step.conceptIds} extras={extras} />
      {decision && decision.feedback.length === 0 && onAnswer && (
        <DecisionForm step={step} busy={busy} onAnswer={onAnswer} />
      )}
      {decision && (decision.feedback.length > 0 || !onAnswer) && <Verdicts step={step} />}
      {!decision && onAnswer && (
        <div className={formCss.actions}>
          <button type="button" className={ui.button} onClick={() => onAnswer([])} disabled={busy}>
            Continuar
          </button>
        </div>
      )}
    </article>
  )
}

function DecisionForm(props: { step: RunStep; busy: boolean; onAnswer: (choices: string[]) => void }) {
  const { step, busy, onAnswer } = props
  const [chosen, setChosen] = useState<string[]>([])
  const { decision } = step
  if (!decision) return null
  return (
    <form
      className={css.question}
      onSubmit={(e) => {
        e.preventDefault()
        onAnswer(chosen)
      }}
    >
      <fieldset className={q.options} disabled={busy}>
        <legend>
          <h3>{decision.question}</h3>
          <p className={formCss.hint}>
            {decision.multiple ? 'Marque quantas quiser.' : 'Escolha uma.'} Depois de confirmar não dá para
            trocar.
          </p>
        </legend>
        {decision.options.map((option, i) => (
          <label key={option.key} className={q.option}>
            <input
              type={decision.multiple ? 'checkbox' : 'radio'}
              name={`decisao-${step.id}`}
              checked={chosen.includes(option.key)}
              onChange={(e) => {
                if (!decision.multiple) return setChosen([option.key])
                setChosen(
                  e.target.checked ? [...chosen, option.key] : chosen.filter((key) => key !== option.key),
                )
              }}
            />
            <span className={q.letter} aria-hidden="true">
              {letter(i)}
            </span>
            <span>{option.text}</span>
          </label>
        ))}
      </fieldset>
      <div className={formCss.actions}>
        <button type="submit" className={ui.button} disabled={busy || chosen.length === 0}>
          {busy ? 'Registrando…' : 'Confirmar decisão'}
        </button>
      </div>
    </form>
  )
}

/** Cada opção comentada: a avaliação em texto, o porquê, a fonte e, na escolhida, o que veio depois. */
function Verdicts({ step }: { step: RunStep }) {
  const { decision } = step
  if (!decision) return null
  return (
    <section className={css.question} aria-labelledby={`comentario-${step.id}`}>
      <h3 id={`comentario-${step.id}`} tabIndex={-1}>
        {decision.question}
      </h3>
      <ul className={css.verdicts}>
        {decision.options.map((option) => {
          const note = decision.feedback.find((f) => f.key === option.key)
          const mine = decision.chosen.includes(option.key)
          return (
            <li key={option.key} data-rating={note?.rating}>
              <p>
                <strong>{option.text}</strong> {mine && <small>(sua escolha)</small>}
              </p>
              {note ? (
                <>
                  <p>
                    <span className={css.tag}>{RATING_LABELS[note.rating]}</span> {note.feedback}{' '}
                    <Refs refs={note.refs} />
                  </p>
                  {note.consequence && (mine || decision.chosen.length === 0) && (
                    <p>Na simulação: {note.consequence}</p>
                  )}
                </>
              ) : (
                <p className={formCss.hint}>Ainda sem avaliação.</p>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
