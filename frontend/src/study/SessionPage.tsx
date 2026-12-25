import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Box, Eye } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApiError,
  api,
  type NextCard,
  nextCardQuery,
  type Rating,
  regionsQuery,
  type StudyCard,
  type StudySearch,
  unwrap,
} from '../api/client'
import { Link, useSearch } from '../nav'
import { FormError } from '../ui/forms'
import { LinkedText } from '../ui/LinkedText'
import { Notice, Place, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import css from './Study.module.css'
import { NeedsAccount } from './StudyPage'
import { clock, FIELD_LABELS, interval, RATINGS, reason } from './words'

type Tally = Record<Rating, number>
const EMPTY: Tally = { ERREI: 0, DIFICIL: 0, BOM: 0, FACIL: 0 }

export function SessionPage() {
  return (
    <NeedsAccount>
      <Session />
    </NeedsAccount>
  )
}

function Session() {
  const search = useSearch('/estudar/sessao')
  const next = useQuery({ ...nextCardQuery(search), refetchOnWindowFocus: false })
  const [sessionId] = useState(() => crypto.randomUUID())
  const [tally, setTally] = useState<Tally>(EMPTY)
  const answered = Object.values(tally).reduce((a, b) => a + b, 0)

  if (next.isPending) return <Skeleton lines={6} label="Buscando o próximo cartão" />
  if (next.isError) {
    return (
      <Notice title="Não consegui buscar o próximo cartão" retry={() => void next.refetch()}>
        Confira sua conexão. O que você já respondeu está guardado.
      </Notice>
    )
  }
  if (!next.data.card) {
    return (
      <Summary
        data={next.data}
        tally={tally}
        answered={answered}
        search={search}
        onMore={() => void next.refetch()}
      />
    )
  }
  return (
    <div className={css.session}>
      <Progress data={next.data} answered={answered} search={search} />
      <CardView
        key={`${next.data.card.id}:${next.data.ordinal}`}
        data={next.data}
        card={next.data.card}
        sessionId={sessionId}
        onAnswered={(rating) => {
          setTally((t) => ({ ...t, [rating]: t[rating] + 1 }))
          void next.refetch()
        }}
        onStale={() => void next.refetch()}
      />
    </div>
  )
}

function Progress({ data, answered, search }: { data: NextCard; answered: number; search: StudySearch }) {
  const regions = useQuery(regionsQuery)
  const region = regions.data?.find((r) => r.id === search.regiao)?.name
  const { learning, review, new: fresh } = data.counts
  return (
    <div className={css.progress}>
      <Link to="/estudar" search={search}>
        Sair da sessão
      </Link>
      <p aria-live="polite">
        {[region, search.tipo && FIELD_LABELS[search.tipo]].filter(Boolean).join(' · ')}
        {(region || search.tipo) && ' · '}
        Falta: {learning} aprendendo, {review} {review === 1 ? 'revisão' : 'revisões'}, {fresh}{' '}
        {fresh === 1 ? 'novo' : 'novos'} · {answered} {answered === 1 ? 'respondido' : 'respondidos'}
      </p>
    </div>
  )
}

/** Um cartão: tenta lembrar, mostra a resposta com a fonte, e você diz como foi. */
function CardView(props: {
  data: NextCard
  card: StudyCard
  sessionId: string
  onAnswered: (rating: Rating) => void
  onStale: () => void
}) {
  const { data, card, sessionId, onAnswered, onStale } = props
  const client = useQueryClient()
  const [revealed, setRevealed] = useState(false)
  // Mesmo identificador em toda tentativa de enviar esta resposta: reenviar não conta duas vezes.
  const [reviewId] = useState(() => crypto.randomUUID())
  const shownAt = useRef(performance.now())
  const front = useRef<HTMLHeadingElement>(null)
  const back = useRef<HTMLHeadingElement>(null)

  useEffect(() => {
    front.current?.focus()
  }, [])

  const answer = useMutation({
    mutationFn: async (rating: Rating) =>
      unwrap(
        await api.POST('/api/v1/study/reviews', {
          body: {
            id: reviewId,
            cardId: card.id,
            sessionId,
            rating,
            ordinal: data.ordinal ?? 1,
            durationMs: Math.min(Math.round(performance.now() - shownAt.current), 600_000),
          },
        }),
      ),
    onSuccess: (outcome) => {
      void client.invalidateQueries({ queryKey: ['study', 'overview'] })
      void client.invalidateQueries({ queryKey: ['study', 'stats'] })
      onAnswered(outcome.rating)
    },
  })
  const stale =
    answer.error instanceof ApiError &&
    (answer.error.code === 'CARTAO_JA_RESPONDIDO' || answer.error.code === 'CARTAO_FORA_DO_AR')

  const reveal = useCallback(() => {
    setRevealed(true)
    requestAnimationFrame(() => back.current?.focus())
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || answer.isPending || answer.isSuccess) return
      const target = e.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName)) return
      if (!revealed && e.key === ' ' && target.tagName !== 'BUTTON' && target.tagName !== 'A') {
        e.preventDefault()
        reveal()
      }
      const choice = RATINGS.find((r) => r.key === e.key)
      if (revealed && choice && !stale) answer.mutate(choice.rating)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [revealed, reveal, answer, stale])

  const preview = new Map(data.answers.map((a) => [a.rating, a.seconds]))
  const name =
    card.structure.lang === 'pt-BR' ? (
      card.structure.text
    ) : (
      <i lang={card.structure.lang}>{card.structure.text}</i>
    )

  return (
    <article className={css.card} aria-labelledby="frente">
      <div className={css.front}>
        <p className={css.kind}>
          {FIELD_LABELS[card.field]} · {data.due && reason(data.due)}
        </p>
        <h1 id="frente" ref={front} tabIndex={-1}>
          {name}
        </h1>
        <p className={css.question}>{card.question}</p>
      </div>

      {!revealed ? (
        <div className={css.actions}>
          <button type="button" className={ui.button} onClick={reveal}>
            <Eye size={18} aria-hidden="true" /> Mostrar resposta
          </button>
          <p className={css.hint}>
            Tente lembrar antes. <span className="com-mouse">Atalho: barra de espaço.</span>
          </p>
        </div>
      ) : (
        <>
          <section className={css.back} aria-labelledby="verso">
            <h2 id="verso" ref={back} tabIndex={-1} className="sr-only">
              Resposta
            </h2>
            <p className={css.answer}>
              <LinkedText text={card.answer} except={card.conceptId} />
            </p>
            <ul className={css.sources} aria-label="Fonte">
              {card.sources.map((s) => (
                <li key={`${s.sourceId}-${s.pageStart}`}>
                  <Link to="/acervo" hash={s.sourceId}>
                    {s.title}, <Place sourceId={s.sourceId} page={s.pageStart} end={s.pageEnd} />
                  </Link>
                </li>
              ))}
            </ul>
            <Link to="/laboratorio" search={{ estrutura: card.conceptId }} className={css.quietLink}>
              <Box size={18} aria-hidden="true" /> Ver no laboratório 3D
            </Link>
          </section>

          <fieldset className={css.ratings} disabled={answer.isPending || answer.isSuccess || stale}>
            <legend>Como foi lembrar?</legend>
            {RATINGS.map(({ rating, label, key }) => (
              <button key={rating} type="button" data-rating={rating} onClick={() => answer.mutate(rating)}>
                <strong>{label}</strong>
                <small>
                  {preview.has(rating) ? `volta em ${interval(preview.get(rating) ?? 0)}` : ''}
                  <span className="com-mouse">tecla {key}</span>
                </small>
              </button>
            ))}
          </fieldset>
          <FormError
            message={
              answer.error
                ? stale
                  ? answer.error.message
                  : `${answer.error.message} Sua resposta não se perde: tente de novo.`
                : undefined
            }
          />
          {answer.isError &&
            (stale ? (
              <button type="button" className={ui.button} onClick={onStale}>
                Próximo cartão
              </button>
            ) : (
              <button
                type="button"
                className={ui.button}
                onClick={() => answer.variables && answer.mutate(answer.variables)}
              >
                Enviar de novo
              </button>
            ))}
        </>
      )}
    </article>
  )
}

function Summary(props: {
  data: NextCard
  tally: Tally
  answered: number
  search: StudySearch
  onMore: () => void
}) {
  const { data, tally, answered, search, onMore } = props
  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [])
  return (
    <section className={css.summary} aria-labelledby="fim">
      <h1 id="fim" ref={heading} tabIndex={-1}>
        {answered > 0 ? 'Sessão concluída' : 'Nada para revisar agora'}
      </h1>
      {answered > 0 && (
        <dl className={css.counts}>
          {RATINGS.map(({ rating, label }) => (
            <div key={rating}>
              <dt>{label}</dt>
              <dd>{tally[rating]}</dd>
            </div>
          ))}
        </dl>
      )}
      <p>
        {data.nextAt
          ? `Um cartão em aprendizado volta às ${clock(data.nextAt)}. Dá para fazer outra coisa e voltar.`
          : answered > 0
            ? 'Os cartões de hoje acabaram. As próximas revisões já estão marcadas.'
            : 'Nenhum cartão vence agora com esse filtro.'}
      </p>
      <div className={css.actions}>
        <Link to="/estudar" search={search} className={ui.button}>
          Voltar ao estudo
        </Link>
        {data.nextAt && (
          <button type="button" className={css.secondaryButton} onClick={onMore}>
            Ver se já voltou
          </button>
        )}
        <Link to="/estudar/progresso">Ver seu progresso</Link>
      </div>
    </section>
  )
}
