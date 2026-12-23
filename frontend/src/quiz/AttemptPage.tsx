import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Box, Check, Clock, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  ApiError,
  type Attempt,
  api,
  attemptQuery,
  type Feedback,
  type QuizResponse,
  regionsQuery,
  type StudentQuestion,
  unwrap,
} from '../api/client'
import { Link, useNavigate, useParams, useSearch } from '../nav'
import css from '../study/Study.module.css'
import { NeedsAccount } from '../study/StudyPage'
import { FormError, formCss } from '../ui/forms'
import { LinkedText } from '../ui/LinkedText'
import { Notice, PageTitle, Place, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import q from './Quiz.module.css'
import {
  letter,
  MODE_LABELS,
  move,
  remaining,
  remainingWords,
  score,
  TYPE_HINTS,
  TYPE_LABELS,
  WHOLE_BODY,
} from './words'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

export function AttemptPage() {
  return (
    <NeedsAccount>
      <Loader />
    </NeedsAccount>
  )
}

function Loader() {
  const { attemptId } = useParams('/questoes/tentativa/:attemptId')
  const attempt = useQuery({ ...attemptQuery(attemptId), refetchOnWindowFocus: false })
  if (attempt.isPending) return <Skeleton lines={8} label="Carregando a tentativa" />
  if (attempt.isError) {
    const missing = attempt.error instanceof ApiError && attempt.error.status === 404
    return (
      <Notice
        title={missing ? 'Tentativa não encontrada' : 'Não consegui carregar a tentativa'}
        retry={missing ? undefined : () => void attempt.refetch()}
      >
        {missing ? (
          <>
            Ela pode ser de outra conta. <Link to="/questoes">Voltar às questões</Link>
          </>
        ) : (
          'Confira sua conexão. O que você já respondeu está guardado.'
        )}
      </Notice>
    )
  }
  return attempt.data.finishedAt ? <Result attempt={attempt.data} /> : <Runner attempt={attempt.data} />
}

/** Uma questão por vez, com a lista de todas para pular. No modo prova, dá para voltar e trocar. */
function Runner({ attempt }: { attempt: Attempt }) {
  const client = useQueryClient()
  const key = attemptQuery(attempt.id).queryKey
  // A questão fica no endereço: quem vai ao laboratório pela correção e volta cai no mesmo lugar.
  const { questao } = useSearch('/questoes/tentativa/:attemptId')
  const navigate = useNavigate()
  const [first] = useState(() => attempt.questions.findIndex((x) => !x.response))
  const asked = attempt.questions.findIndex((x) => x.position === questao)
  const index = Math.max(asked >= 0 ? asked : first, 0)
  const setIndex = (next: number) =>
    void navigate({
      to: '/questoes/tentativa/:attemptId',
      params: { attemptId: attempt.id },
      search: { questao: attempt.questions[next]?.position },
      replace: true,
    })
  const [confirming, setConfirming] = useState(false)
  const [expired, setExpired] = useState(false)
  const question = attempt.questions[index]
  const refresh = () => client.invalidateQueries({ queryKey: key })
  const saved = (updated: StudentQuestion) =>
    client.setQueryData(key, (old: Attempt | undefined) => {
      if (!old) return old
      const questions = old.questions.map((x) => (x.position === updated.position ? updated : x))
      return { ...old, questions, answered: questions.filter((x) => x.response).length }
    })
  const finish = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/quiz/attempts/{id}/finish', { params: { path: { id: attempt.id } } })),
    onSuccess: async (result) => {
      client.setQueryData(key, result)
      await client.invalidateQueries({ queryKey: ['quiz', 'overview'] })
      await client.invalidateQueries({ queryKey: ['quiz', 'stats'] })
    },
  })
  const unanswered = attempt.total - attempt.answered
  if (!question) return null

  return (
    <div className={q.runner}>
      <PageTitle className="sr-only">{attempt.title}</PageTitle>
      <div className={css.progress}>
        <Link to="/questoes">Sair (fica guardado)</Link>
        <p aria-live="polite">
          {attempt.title} · {MODE_LABELS[attempt.mode]} · {attempt.answered} de {attempt.total} respondidas
        </p>
        {attempt.deadlineAt && (
          <Timer
            deadlineAt={attempt.deadlineAt}
            now={attempt.now}
            onZero={() => setExpired(true)}
            onClosed={() => void refresh()}
          />
        )}
      </div>

      <nav aria-label="Questões desta tentativa" className={q.palette}>
        <ol>
          {attempt.questions.map((x, i) => (
            <li key={x.position}>
              <button
                type="button"
                aria-current={i === index ? 'step' : undefined}
                data-state={
                  x.feedback
                    ? x.feedback.correct
                      ? 'certa'
                      : 'errada'
                    : x.response
                      ? 'respondida'
                      : 'aberta'
                }
                aria-label={`Questão ${x.position}, ${
                  x.feedback
                    ? x.feedback.correct
                      ? 'certa'
                      : 'errada'
                    : x.response
                      ? 'respondida'
                      : 'sem resposta'
                }`}
                onClick={() => setIndex(i)}
              >
                {x.position}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <QuestionCard
        key={question.position}
        attempt={attempt}
        question={question}
        disabled={expired}
        onSaved={saved}
        onStale={() => void refresh()}
        onPrevious={index > 0 ? () => setIndex(index - 1) : undefined}
        onNext={index < attempt.questions.length - 1 ? () => setIndex(index + 1) : undefined}
      />

      <section className={q.finish} aria-label="Finalizar">
        {!confirming ? (
          <button type="button" className={formCss.secondary} onClick={() => setConfirming(true)}>
            Finalizar {attempt.mode === 'PROVA' ? 'e ver a correção' : 'a prática'}
          </button>
        ) : (
          <div className={q.confirm}>
            <p>
              {unanswered > 0
                ? `${unanswered} ${unanswered === 1 ? 'questão ficou' : 'questões ficaram'} sem resposta e ${
                    unanswered === 1 ? 'conta' : 'contam'
                  } como errada${unanswered === 1 ? '' : 's'}. `
                : ''}
              Depois de finalizar não dá para mudar.
            </p>
            <div className={css.actions}>
              <button
                type="button"
                className={ui.button}
                onClick={() => finish.mutate()}
                disabled={finish.isPending}
              >
                Finalizar agora
              </button>
              <button type="button" className={formCss.secondary} onClick={() => setConfirming(false)}>
                Continuar respondendo
              </button>
            </div>
          </div>
        )}
        <FormError message={message(finish.error)} />
      </section>
    </div>
  )
}

/** Relógio pelo horário do servidor. No zero trava as respostas; o servidor fecha a prova logo depois. */
function Timer(props: { deadlineAt: string; now: string; onZero: () => void; onClosed: () => void }) {
  const { deadlineAt, now, onZero, onClosed } = props
  const offset = useMemo(() => Date.parse(now) - Date.now(), [now])
  const [ms, setMs] = useState(() => Date.parse(deadlineAt) - (Date.now() + offset))
  // Os avisos mudam a cada desenho da página; o relógio usa sempre o mais recente sem reiniciar.
  const notify = useRef({ onZero, onClosed, zeroed: false, closed: false })
  notify.current.onZero = onZero
  notify.current.onClosed = onClosed
  useEffect(() => {
    const tick = setInterval(() => {
      const value = Date.parse(deadlineAt) - (Date.now() + offset)
      setMs(value)
      const n = notify.current
      if (value <= 0 && !n.zeroed) {
        n.zeroed = true
        n.onZero()
      }
      // O servidor dá alguns segundos de folga para a última resposta chegar.
      if (value <= -6_000 && !n.closed) {
        n.closed = true
        n.onClosed()
      }
    }, 1_000)
    return () => clearInterval(tick)
  }, [deadlineAt, offset])
  return (
    <>
      <p
        className={q.timer}
        role="timer"
        aria-label={`Tempo restante: ${remainingWords(ms)}`}
        data-low={ms < 60_000}
      >
        <Clock size={16} aria-hidden="true" /> {ms > 0 ? remaining(ms) : 'Tempo esgotado'}
      </p>
      <p className="sr-only" aria-live="polite">
        {ms > 0 && ms <= 60_000 ? 'Falta menos de 1 minuto.' : ms <= 0 ? 'O tempo acabou.' : ''}
      </p>
    </>
  )
}

const empty = (response?: QuizResponse | null) => !response

/** Resposta em texto, sem os campos vazios que o servidor devolve: serve para saber se mudou. */
const same = (response?: QuizResponse | null) =>
  JSON.stringify(
    response
      ? Object.fromEntries(Object.entries(response).filter(([, v]) => v !== null && v !== undefined))
      : null,
  )

function complete(question: StudentQuestion, response: QuizResponse | null): boolean {
  if (!response) return false
  switch (question.type) {
    case 'ESCOLHA_UNICA':
      return response.choices?.length === 1
    case 'ESCOLHA_MULTIPLA':
      return (response.choices?.length ?? 0) > 0
    case 'ORDENACAO':
      return response.choices?.length === question.choices.length
    case 'VERDADEIRO_FALSO':
      return response.truth !== undefined && response.truth !== null
    case 'ASSOCIACAO':
      return question.lefts.every((l) => response.matches?.[l.key])
    case 'RESPOSTA_CURTA':
      return Boolean(response.text?.trim())
  }
}

function QuestionCard(props: {
  attempt: Attempt
  question: StudentQuestion
  disabled: boolean
  onSaved: (question: StudentQuestion) => void
  onStale: () => void
  onPrevious?: () => void
  onNext?: () => void
}) {
  const { attempt, question, disabled, onSaved, onStale, onPrevious, onNext } = props
  const study = attempt.mode === 'ESTUDO'
  const locked = study && !empty(question.response)
  const [draft, setDraft] = useState<QuizResponse | null>(
    question.response ??
      (question.type === 'ORDENACAO' ? { choices: question.choices.map((c) => c.key) } : null),
  )
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  const dirty = !locked && same(draft) !== same(question.response)
  const save = useMutation({
    mutationFn: async (response: QuizResponse | null) =>
      unwrap(
        await api.PUT('/api/v1/quiz/attempts/{id}/questions/{position}', {
          params: { path: { id: attempt.id, position: question.position } },
          body: { response },
        }),
      ),
    onSuccess: onSaved,
  })
  const stale =
    save.error instanceof ApiError &&
    ['TEMPO_ESGOTADO', 'TENTATIVA_FINALIZADA'].includes(save.error.code ?? '')
  const ready = complete(question, draft)
  const busy = save.isPending || disabled

  const saveAndGo = async (go?: () => void) => {
    if (dirty && ready) await save.mutateAsync(draft)
    go?.()
  }

  return (
    <article className={css.card} aria-labelledby={`questao-${question.position}`}>
      <div className={css.front}>
        <p className={css.kind}>
          Questão {question.position} de {attempt.total} · {TYPE_LABELS[question.type]}
        </p>
        <h2 id={`questao-${question.position}`} ref={heading} tabIndex={-1} className={q.stem}>
          {question.stem}
        </h2>
        <p className={css.hint}>{TYPE_HINTS[question.type]}</p>
      </div>

      <AnswerInput
        question={question}
        value={draft}
        onChange={setDraft}
        disabled={locked || busy}
        feedback={question.feedback ?? undefined}
      />

      {question.feedback && <FeedbackView question={question} feedback={question.feedback} />}

      <FormError
        message={
          save.error
            ? stale
              ? save.error.message
              : `${message(save.error)} Sua resposta não se perde: tente de novo.`
            : undefined
        }
      />
      {stale && (
        <button type="button" className={ui.button} onClick={onStale}>
          Ver resultado
        </button>
      )}

      <div className={css.actions}>
        {study && !locked && (
          <button
            type="button"
            className={ui.button}
            disabled={!ready || busy}
            onClick={() => draft && save.mutate(draft)}
          >
            {save.isPending ? 'Conferindo…' : 'Conferir'}
          </button>
        )}
        {!study && (
          <button
            type="button"
            className={ui.button}
            disabled={busy || (!ready && dirty)}
            onClick={() => void saveAndGo(onNext)}
          >
            {save.isPending
              ? 'Salvando…'
              : onNext
                ? dirty
                  ? 'Salvar e seguir'
                  : 'Próxima'
                : dirty
                  ? 'Salvar'
                  : 'Salva'}
          </button>
        )}
        {study && locked && onNext && (
          <button type="button" className={ui.button} onClick={onNext}>
            Próxima
          </button>
        )}
        {onPrevious && (
          <button
            type="button"
            className={formCss.secondary}
            onClick={() => void saveAndGo(onPrevious)}
            disabled={busy}
          >
            Anterior
          </button>
        )}
        {!study && question.response && (
          <button
            type="button"
            className={formCss.secondary}
            disabled={busy}
            onClick={() => {
              setDraft(question.type === 'ORDENACAO' ? { choices: question.choices.map((c) => c.key) } : null)
              save.mutate(null)
            }}
          >
            Apagar resposta
          </button>
        )}
      </div>
    </article>
  )
}

/** Os controles de cada tipo. Depois da correção, mostram o que a pessoa respondeu, travados. */
function AnswerInput(props: {
  question: StudentQuestion
  value: QuizResponse | null
  onChange: (value: QuizResponse | null) => void
  disabled: boolean
  feedback?: Feedback
}) {
  const { question, value, onChange, disabled, feedback } = props
  const name = `q${question.position}`
  const right = new Set(feedback?.choices.filter((c) => c.correct).map((c) => c.key))
  const mark = (key: string) =>
    feedback ? right.has(key) ? <Check size={16} aria-label="certa" /> : null : null

  switch (question.type) {
    case 'ESCOLHA_UNICA':
    case 'ESCOLHA_MULTIPLA': {
      const multiple = question.type === 'ESCOLHA_MULTIPLA'
      const chosen = new Set(value?.choices ?? [])
      return (
        <fieldset className={q.options} disabled={disabled}>
          <legend className="sr-only">Alternativas</legend>
          {question.choices.map((choice, i) => (
            <label
              key={choice.key}
              className={q.option}
              data-right={feedback ? right.has(choice.key) : undefined}
            >
              <input
                type={multiple ? 'checkbox' : 'radio'}
                name={name}
                checked={chosen.has(choice.key)}
                onChange={(e) => {
                  if (!multiple) return onChange({ choices: [choice.key] })
                  const next = new Set(chosen)
                  if (e.target.checked) next.add(choice.key)
                  else next.delete(choice.key)
                  onChange(next.size ? { choices: [...next] } : null)
                }}
              />
              <span className={q.letter} aria-hidden="true">
                {letter(i)}
              </span>
              <span>{choice.text}</span>
              {mark(choice.key)}
            </label>
          ))}
        </fieldset>
      )
    }
    case 'VERDADEIRO_FALSO':
      return (
        <fieldset className={q.options} disabled={disabled}>
          <legend className="sr-only">Sua resposta</legend>
          {[true, false].map((truth) => (
            <label
              key={String(truth)}
              className={q.option}
              data-right={feedback ? feedback.statementTrue === truth : undefined}
            >
              <input
                type="radio"
                name={name}
                checked={value?.truth === truth}
                onChange={() => onChange({ truth })}
              />
              <span>{truth ? 'Verdadeira' : 'Falsa'}</span>
            </label>
          ))}
        </fieldset>
      )
    case 'ORDENACAO':
      return <OrderInput question={question} value={value} onChange={onChange} disabled={disabled} />
    case 'ASSOCIACAO': {
      const matches = value?.matches ?? {}
      return (
        <fieldset className={q.matches} disabled={disabled}>
          <legend className="sr-only">Pares</legend>
          {question.lefts.map((left) => (
            <label key={left.key} className={q.matchRow}>
              <span>{left.text}</span>
              <select
                value={matches[left.key] ?? ''}
                onChange={(e) => {
                  const next = { ...matches, [left.key]: e.target.value }
                  if (!e.target.value) delete next[left.key]
                  onChange(Object.keys(next).length ? { matches: next } : null)
                }}
              >
                <option value="">Escolha o par</option>
                {question.rights.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.text}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </fieldset>
      )
    }
    case 'RESPOSTA_CURTA':
      return (
        <label className={formCss.field}>
          <span>Sua resposta</span>
          <input
            type="text"
            maxLength={200}
            value={value?.text ?? ''}
            disabled={disabled}
            onChange={(e) => onChange(e.target.value ? { text: e.target.value } : null)}
          />
        </label>
      )
  }
}

function OrderInput(props: {
  question: StudentQuestion
  value: QuizResponse | null
  onChange: (value: QuizResponse) => void
  disabled: boolean
}) {
  const { question, value, onChange, disabled } = props
  const text = new Map(question.choices.map((c) => [c.key, c.text]))
  const order = value?.choices?.length ? value.choices : question.choices.map((c) => c.key)
  const [said, setSaid] = useState('')
  const shift = (index: number, step: -1 | 1) => {
    const next = move(order, index, step)
    onChange({ choices: next })
    setSaid(`${text.get(order[index] ?? '')} agora é o item ${index + step + 1} de ${order.length}.`)
  }
  return (
    <div>
      <ol className={q.order}>
        {order.map((key, i) => (
          <li key={key}>
            <span>{text.get(key)}</span>
            <button
              type="button"
              className={formCss.secondary}
              aria-label={`Subir: ${text.get(key)}`}
              disabled={disabled || i === 0}
              onClick={() => shift(i, -1)}
            >
              <ArrowUp size={18} aria-hidden="true" />
            </button>
            <button
              type="button"
              className={formCss.secondary}
              aria-label={`Descer: ${text.get(key)}`}
              disabled={disabled || i === order.length - 1}
              onClick={() => shift(i, 1)}
            >
              <ArrowDown size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      <p className="sr-only" aria-live="polite">
        {said}
      </p>
    </div>
  )
}

/** Certo ou errado, o gabarito, a explicação de quem escreveu e a fonte com a página. */
function FeedbackView({ question, feedback }: { question: StudentQuestion; feedback: Feedback }) {
  const text = new Map(question.choices.map((c) => [c.key, c.text]))
  const rights = new Map(question.rights.map((c) => [c.key, c.text]))
  const explained = question.choices
    .map((c, i) => ({ ...c, i, note: feedback.choices.find((f) => f.key === c.key) }))
    .filter((c) => c.note?.explanation)
  const answered = Boolean(question.response)
  return (
    <section
      className={q.feedback}
      data-correct={feedback.correct}
      aria-labelledby={`correcao-${question.position}`}
    >
      <h3 id={`correcao-${question.position}`}>
        {feedback.correct ? (
          <>
            <Check size={18} aria-hidden="true" /> Certo
          </>
        ) : (
          <>
            <X size={18} aria-hidden="true" /> {answered ? 'Errado' : 'Sem resposta'}
          </>
        )}
      </h3>
      {question.type === 'VERDADEIRO_FALSO' && (
        <p>A afirmação é {feedback.statementTrue ? 'verdadeira' : 'falsa'}.</p>
      )}
      {question.type === 'ORDENACAO' && (
        <>
          <p>Ordem certa:</p>
          <ol>
            {feedback.order.map((key) => (
              <li key={key}>
                <LinkedText text={text.get(key) ?? ''} />
              </li>
            ))}
          </ol>
        </>
      )}
      {question.type === 'ASSOCIACAO' && (
        <ul>
          {question.lefts.map((left) => (
            <li key={left.key}>
              <LinkedText text={`${left.text} → ${rights.get(feedback.matches[left.key] ?? '') ?? ''}`} />
              {question.response?.matches?.[left.key] && question.response.matches[left.key] !== left.key && (
                <small> (você ligou a {rights.get(question.response.matches[left.key] ?? '')})</small>
              )}
            </li>
          ))}
        </ul>
      )}
      {question.type === 'RESPOSTA_CURTA' && (
        <p>
          {feedback.accepted.length === 1 ? 'Resposta aceita' : 'Respostas aceitas'}:{' '}
          <LinkedText text={feedback.accepted.join('; ')} />
        </p>
      )}
      {(question.type === 'ESCOLHA_UNICA' || question.type === 'ESCOLHA_MULTIPLA') && (
        <p>
          {feedback.choices.filter((c) => c.correct).length === 1 ? 'Certa' : 'Certas'}:{' '}
          <LinkedText
            text={question.choices
              .flatMap((c, i) =>
                feedback.choices.find((f) => f.key === c.key)?.correct ? `${letter(i)}. ${c.text}` : [],
              )
              .join('; ')}
          />
        </p>
      )}
      {explained.length > 0 && (
        <ul className={q.explanations}>
          {explained.map((c) => (
            <li key={c.key}>
              <strong>{letter(c.i)}.</strong> <LinkedText text={c.note?.explanation ?? ''} />
            </li>
          ))}
        </ul>
      )}
      {feedback.explanation && (
        <p>
          <LinkedText text={feedback.explanation} />
        </p>
      )}
      <ul className={css.sources} aria-label="Fonte">
        {feedback.sources.map((s) => (
          <li key={`${s.sourceId}-${s.pageStart}`}>
            <Link to="/acervo" hash={s.sourceId}>
              {s.title}, <Place sourceId={s.sourceId} page={s.pageStart} end={s.pageEnd} />
            </Link>
          </li>
        ))}
      </ul>
      {question.conceptId && (
        <Link to="/laboratorio" search={{ estrutura: question.conceptId }} className={css.quietLink}>
          <Box size={18} aria-hidden="true" /> Ver no laboratório 3D
        </Link>
      )}
    </section>
  )
}

function Result({ attempt }: { attempt: Attempt }) {
  const navigate = useNavigate()
  const regions = useQuery(regionsQuery)
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  const wrong = attempt.questions.filter((x) => !x.feedback?.correct).length
  const redo = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/quiz/attempts', {
          body: {
            id: crypto.randomUUID(),
            mode: 'ESTUDO',
            regionId: attempt.filters?.regionId ?? undefined,
            topicId: attempt.filters?.topicId ?? undefined,
            count: 50,
            onlyMissed: true,
          },
        }),
      ),
    onSuccess: (next) => navigate({ to: '/questoes/tentativa/:attemptId', params: { attemptId: next.id } }),
  })
  const regionName = (id: string) => regions.data?.find((r) => r.id === id)?.name ?? WHOLE_BODY.name

  return (
    <div className={q.runner}>
      <section className={css.summary} aria-labelledby="resultado">
        <p className={css.kind}>
          {attempt.title} · {MODE_LABELS[attempt.mode]}
        </p>
        <h1 id="resultado" ref={heading} tabIndex={-1}>
          {score(attempt.correct ?? 0, attempt.total)}
        </h1>
        {attempt.finishReason === 'TEMPO' && (
          <p>O tempo acabou e a prova foi fechada com o que estava respondido.</p>
        )}
        {attempt.regions.length > 1 && (
          <dl className={q.regions}>
            {attempt.regions.map((r) => (
              <div key={r.key}>
                <dt>{regionName(r.key)}</dt>
                <dd>{score(r.correct, r.answered)}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className={css.actions}>
          {wrong > 0 && (
            <button
              type="button"
              className={ui.button}
              onClick={() => redo.mutate()}
              disabled={redo.isPending}
            >
              Refazer as erradas
            </button>
          )}
          <Link to="/questoes" className={wrong > 0 ? formCss.secondary : ui.button}>
            Voltar às questões
          </Link>
          <Link to="/questoes/desempenho">Seu desempenho</Link>
        </div>
        <FormError message={message(redo.error)} />
      </section>

      <section aria-labelledby="revisao" className={q.review}>
        <h2 id="revisao">Correção</h2>
        {attempt.questions.map((x) => (
          <article key={x.position} className={css.card} aria-labelledby={`questao-${x.position}`}>
            <div className={css.front}>
              <p className={css.kind}>
                Questão {x.position} · {TYPE_LABELS[x.type]}
              </p>
              <h3 id={`questao-${x.position}`} className={q.stem}>
                {x.stem}
              </h3>
            </div>
            <AnswerInput
              question={x}
              value={x.response ?? null}
              onChange={() => {}}
              disabled
              feedback={x.feedback ?? undefined}
            />
            {x.feedback && <FeedbackView question={x} feedback={x.feedback} />}
          </article>
        ))}
      </section>
    </div>
  )
}
