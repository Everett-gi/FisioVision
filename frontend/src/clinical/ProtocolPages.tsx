import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import {
  ApiError,
  api,
  type CitedText,
  type ClinicalExtras,
  type ProtocolBody,
  type ProtocolExercise,
  type ProtocolPhase,
  type ProtocolView,
  protocolQuery,
  protocolsQuery,
  regionsQuery,
  sourcesQuery,
  unwrap,
} from '../api/client'
import m from '../maps/Maps.module.css'
import { Link, useParams } from '../nav'
import { when } from '../quiz/words'
import { Choice, NeedsAccount } from '../study/StudyPage'
import { FormError, formCss } from '../ui/forms'
import { Notice, PageTitle, Skeleton } from '../ui/parts'
import css from './Clinical.module.css'
import {
  CitedList,
  EducationalNotice,
  EvidenceNote,
  Refs,
  Related,
  ReviewSealView,
  Structures,
} from './parts'
import { byKind, missingDose, PARAMETER_LABELS } from './words'

const WHY = 'As fases que você já estudou são guardadas na sua conta.'

export function ProtocolsPage() {
  return (
    <NeedsAccount why={WHY}>
      <ProtocolList />
    </NeedsAccount>
  )
}

function ProtocolList() {
  const protocols = useQuery(protocolsQuery)
  const regions = useQuery(regionsQuery)
  const sources = useQuery(sourcesQuery)
  const regionName = (id?: string | null) => regions.data?.find((r) => r.id === id)?.name
  const sourceTitle = (id: string) => sources.data?.find((s) => s.id === id)?.title
  return (
    <div className={m.page}>
      <header>
        <h1>Protocolos de exercícios</h1>
        <p className={m.lead}>
          O que as diretrizes descrevem, fase por fase, com a página de cada parâmetro e a força da evidência.
          É material de estudo, não prescrição.
        </p>
      </header>
      {protocols.isPending && <Skeleton lines={6} label="Carregando os protocolos" />}
      {protocols.isError && (
        <Notice title="Não consegui carregar os protocolos" retry={() => void protocols.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {protocols.data?.length === 0 && (
        <p className={m.lead}>
          Ainda não há protocolos no ar. Um protocolo só aparece aqui depois de conferido com a diretriz.
        </p>
      )}
      <ul className={m.cards}>
        {(protocols.data ?? []).map((p) => (
          <li key={p.id}>
            <h2>
              <Link to="/protocolos/:protocolId" params={{ protocolId: p.id }}>
                {p.title}
              </Link>
            </h2>
            <p className={m.lead}>
              {p.phases} {p.phases === 1 ? 'fase' : 'fases'}
              {p.studiedPhases > 0 &&
                `, ${p.studiedPhases} ${p.studiedPhases === 1 ? 'estudada' : 'estudadas'}`}
              {regionName(p.regionId) && ` · ${regionName(p.regionId)}`}
            </p>
            {p.summary && <p>{p.summary}</p>}
            {sourceTitle(p.guidelineId) && (
              <p className={formCss.hint}>Fonte: {sourceTitle(p.guidelineId)}</p>
            )}
            {p.limitedEvidence && (
              <p className={css.evidence} data-caution="true">
                <TriangleAlert size={16} aria-hidden="true" /> <span>Evidência limitada</span>
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function ProtocolPage() {
  return (
    <NeedsAccount why={WHY}>
      <ProtocolLoader />
    </NeedsAccount>
  )
}

function ProtocolLoader() {
  const { protocolId } = useParams('/protocolos/:protocolId')
  const protocol = useQuery(protocolQuery(protocolId))
  if (protocol.isPending) return <Skeleton lines={8} label="Carregando o protocolo" />
  if (protocol.isError) {
    const gone = protocol.error instanceof ApiError && protocol.error.status === 404
    return (
      <Notice title={gone ? 'Este protocolo não está no ar' : 'Não consegui carregar o protocolo'}>
        <Link to="/protocolos">Voltar aos protocolos</Link>
      </Notice>
    )
  }
  const p = protocol.data
  return (
    <div className={css.page}>
      <header>
        <p>
          <Link to="/protocolos">Protocolos de exercícios</Link>
        </p>
        <PageTitle>{p.title}</PageTitle>
        {p.summary && <p className={css.lead}>{p.summary}</p>}
      </header>
      <EducationalNotice text={p.notice} />
      <ReviewSealView review={p.review} number={p.number} />
      {p.objective && (
        <p>
          <strong>Para estudar:</strong> {p.objective}
        </p>
      )}
      <ProtocolContent body={p.body} extras={p.extras} view={p} />
      <Related extras={p.extras} />
    </div>
  )
}

/** O protocolo inteiro. Sem `view`, é a prévia do dono: não há fase para marcar como estudada. */
export function ProtocolContent(props: { body: ProtocolBody; extras?: ClinicalExtras; view?: ProtocolView }) {
  const { body, extras, view } = props
  const sources = useQuery(sourcesQuery)
  const guideline = sources.data?.find((s) => s.id === body.guidelineId)
  const [phase, setPhase] = useState<string>()
  const studied = (id: string) => view?.progress.some((x) => x.phaseId === id)
  const shown = phase ? body.phases.filter((x) => x.id === phase) : body.phases
  const weak = body.phases.flatMap((x) => x.exercises).some((x) => missingDose(x).length > 0)
  return (
    <>
      <section className={css.block} aria-labelledby="fonte-do-protocolo">
        <h2 id="fonte-do-protocolo">De onde vem</h2>
        <dl className={css.facts}>
          {guideline && (
            <div>
              <dt>Fonte principal</dt>
              <dd>
                <Link to="/acervo" hash={guideline.id}>
                  {guideline.title}
                </Link>
                {guideline.year && ` (${guideline.year})`}
              </dd>
            </div>
          )}
          {body.condition && (
            <div>
              <dt>Descrito para</dt>
              <dd>
                {body.condition.text} <Refs refs={body.condition.refs} />
              </dd>
            </div>
          )}
        </dl>
        <EvidenceNote evidence={body.evidence} />
        {weak && (
          <p className={css.gap}>
            Alguns exercícios estão sem parte da dose. O que falta aparece escrito em cada um: não complete
            por conta própria.
          </p>
        )}
      </section>
      <section className={css.block} aria-labelledby="cuidados">
        <h2 id="cuidados">Contraindicações e cuidados</h2>
        {body.contraindicationsMissing ? (
          <p className={css.gap}>
            A fonte não traz contraindicações. Isso não quer dizer que elas não existam.
          </p>
        ) : (
          <Cited title="Contraindicações" items={body.contraindications} />
        )}
        <Cited title="Precauções" items={body.precautions} />
        <Cited title="Sinais para interromper" items={body.stop} />
        <Cited title="Quem entra e quem não entra" items={body.criteria} />
      </section>
      <section className={css.block} aria-labelledby="fases">
        <h2 id="fases">Fases</h2>
        {body.phases.length > 1 && (
          <fieldset className={m.choices}>
            <legend className="sr-only">Mostrar</legend>
            <Choice pressed={!phase} onClick={() => setPhase(undefined)}>
              Todas
            </Choice>
            {body.phases.map((x, i) => (
              <Choice key={x.id} pressed={phase === x.id} onClick={() => setPhase(x.id)}>
                {i + 1}. {x.name}
                {studied(x.id) && ' (estudada)'}
              </Choice>
            ))}
          </fieldset>
        )}
        <ol className={css.steps}>
          {shown.map((x) => (
            <li key={x.id}>
              <Phase
                phase={x}
                position={body.phases.indexOf(x) + 1}
                last={body.phases.indexOf(x) === body.phases.length - 1}
                extras={extras}
                view={view}
              />
            </li>
          ))}
        </ol>
      </section>
    </>
  )
}

function Cited({ title, items }: { title: string; items: CitedText[] }) {
  if (items.length === 0) return null
  return (
    <div>
      <h3>{title}</h3>
      <CitedList items={items} />
    </div>
  )
}

function Phase(props: {
  phase: ProtocolPhase
  position: number
  last: boolean
  extras?: ClinicalExtras
  view?: ProtocolView
}) {
  const { phase, position, last, extras, view } = props
  return (
    <article className={css.phase} aria-labelledby={`fase-${phase.id}`}>
      <h3 id={`fase-${phase.id}`}>
        {position}. {phase.name}
      </h3>
      {phase.goals.length > 0 && (
        <div>
          <p className={css.kind}>Objetivos</p>
          <CitedList items={phase.goals} />
        </div>
      )}
      {phase.exercises.map((exercise) => (
        <Exercise key={exercise.id} exercise={exercise} phase={phase.name} extras={extras} />
      ))}
      {(phase.advance.length > 0 || phase.advanceMissing || !last) && (
        <div className={css.exercise}>
          <h4>Para avançar</h4>
          {phase.advance.length > 0 ? (
            <CitedList items={phase.advance} />
          ) : (
            <p className={css.gap}>A fonte não define critério para avançar desta fase.</p>
          )}
        </div>
      )}
      {view && <Studied view={view} phase={phase} />}
    </article>
  )
}

function Exercise(props: { exercise: ProtocolExercise; phase: string; extras?: ClinicalExtras }) {
  const { exercise, phase, extras } = props
  const gaps = missingDose(exercise)
  const video = extras?.videos.find((v) => v.id === exercise.videoId)
  return (
    // O mesmo exercício volta em outra fase: sem a fase, o leitor de tela lista dois lugares com o mesmo nome.
    <section className={css.exercise} aria-label={`${exercise.name}, ${phase}`}>
      <h4>{exercise.name}</h4>
      <dl className={css.facts}>
        {byKind(exercise).map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa da versão
          <div key={i}>
            <dt>{PARAMETER_LABELS[p.kind]}</dt>
            <dd>
              {p.text} <Refs refs={p.refs} />
            </dd>
          </div>
        ))}
      </dl>
      {gaps.length > 0 && <p className={css.gap}>Sem registro aqui: {gaps.join(', ')}.</p>}
      <EvidenceNote evidence={exercise.evidence} />
      <Structures ids={exercise.conceptIds} extras={extras} />
      {video && (
        <p>
          Vídeo:{' '}
          <Link to="/videos/:videoId" params={{ videoId: video.id }}>
            {video.title}
          </Link>
        </p>
      )}
    </section>
  )
}

function Studied({ view, phase }: { view: ProtocolView; phase: ProtocolPhase }) {
  const client = useQueryClient()
  const mine = view.progress.find((x) => x.phaseId === phase.id)
  const mark = useMutation({
    mutationFn: async (studied: boolean) =>
      unwrap(
        await api.PUT('/api/v1/protocols/{id}/phases/{phaseId}', {
          params: { path: { id: view.id, phaseId: phase.id } },
          body: { studied },
        }),
      ),
    onSuccess: async (updated) => {
      client.setQueryData(protocolQuery(view.id).queryKey, updated)
      await client.invalidateQueries({ queryKey: protocolsQuery.queryKey, exact: true })
    },
  })
  return (
    <div className={formCss.actions}>
      <Choice pressed={Boolean(mine)} onClick={() => mark.mutate(!mine)} disabled={mark.isPending}>
        Fase estudada
      </Choice>
      {mine && (
        <span className={formCss.hint}>
          Marcada em {when(mine.studiedAt)}
          {mine.number !== view.number && `, na versão ${mine.number}. O protocolo mudou depois: releia.`}
        </span>
      )}
      <FormError message={mark.error instanceof Error ? mark.error.message : undefined} />
    </div>
  )
}
