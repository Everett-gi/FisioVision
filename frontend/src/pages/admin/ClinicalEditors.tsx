import { useQuery } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { createContext, type ReactNode, useContext, useId, useState } from 'react'
import {
  api,
  type CaseBody,
  type CaseDecision,
  type CaseFact,
  type CaseOption,
  type CaseStage,
  type CaseStep,
  type ChoiceRating,
  type CitedText,
  type ClinicalLinks,
  catalogQuery,
  type Evidence,
  type EvidenceLevel,
  type ExerciseParameter,
  type ParameterKind,
  type ProtocolBody,
  type ProtocolExercise,
  type ProtocolPhase,
  type QuestionRef,
  sourcesQuery,
  unwrap,
} from '../../api/client'
import cl from '../../clinical/Clinical.module.css'
import {
  EVIDENCE_LABELS,
  EVIDENCES,
  PARAMETER_LABELS,
  PARAMETERS,
  RATING_LABELS,
  RATINGS,
  STAGE_LABELS,
  STAGES,
} from '../../clinical/words'
import { letter, move } from '../../quiz/words'
import { formCss as css } from '../../ui/forms'
import { ConceptName } from '../../ui/parts'
import ad from './admin.module.css'
import { ConceptSearch } from './ConceptSearch'
import { SourcePage } from './ContentItemPage'
import { References } from './QuestionEditPage'

/** Fonte que já vem escolhida ao citar mais uma página: a principal, ou a última que o rascunho usou. */
export const SuggestedSource = createContext<string | null | undefined>(undefined)

const replace = <T,>(list: T[], index: number, change: Partial<T>): T[] =>
  list.map((x, i) => (i === index ? { ...x, ...change } : x))
const without = <T,>(list: T[], index: number): T[] => list.filter((_, i) => i !== index)

function RefsBox({ refs, setRefs }: { refs: QuestionRef[]; setRefs: (refs: QuestionRef[]) => void }) {
  const suggested = useContext(SuggestedSource)
  const [page, setPage] = useState<QuestionRef>()
  return (
    <details className={ad.refsBox}>
      <summary>Fonte e página ({refs.length})</summary>
      <References refs={refs} setRefs={setRefs} onFocus={setPage} legend="Fonte" suggested={suggested} />
      {page && <SourcePage reference={page} />}
    </details>
  )
}

function Text(props: { label: string; value: string; onChange: (value: string) => void; long?: boolean }) {
  const { label, value, onChange, long } = props
  const id = useId()
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      {long ? (
        <textarea
          id={id}
          className={cl.input}
          value={value}
          maxLength={800}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <input
          id={id}
          type="text"
          className={cl.input}
          value={value}
          maxLength={200}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </div>
  )
}

function Add({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <div>
      <button type="button" className={css.secondary} onClick={onClick}>
        <Plus size={18} aria-hidden="true" /> {children}
      </button>
    </div>
  )
}

/** Subir, descer e tirar um item da lista. `name` completa o rótulo: "Subir etapa 2". */
function RowActions<T>(props: { name: string; list: T[]; index: number; setList: (list: T[]) => void }) {
  const { name, list, index, setList } = props
  return (
    <div className={cl.rowActions}>
      <button
        type="button"
        className={css.secondary}
        aria-label={`Subir ${name}`}
        disabled={index === 0}
        onClick={() => setList(move(list, index, -1))}
      >
        <ArrowUp size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={css.secondary}
        aria-label={`Descer ${name}`}
        disabled={index === list.length - 1}
        onClick={() => setList(move(list, index, 1))}
      >
        <ArrowDown size={18} aria-hidden="true" />
      </button>
      <button
        type="button"
        className={css.secondary}
        aria-label={`Tirar ${name}`}
        onClick={() => setList(without(list, index))}
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    </div>
  )
}

/** Lista de afirmações, cada uma com a fonte dela. */
function CitedEditor(props: {
  legend: string
  item: string
  items: CitedText[]
  setItems: (items: CitedText[]) => void
}) {
  const { legend, item, items, setItems } = props
  return (
    <fieldset className={cl.nested}>
      <legend>{legend}</legend>
      {items.map((x, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
        <div key={i} className={ad.itemBox}>
          <Text
            label={`${item} ${i + 1}`}
            long
            value={x.text}
            onChange={(text) => setItems(replace(items, i, { text }))}
          />
          <RefsBox refs={x.refs} setRefs={(refs) => setItems(replace(items, i, { refs }))} />
          <RowActions name={`${item.toLowerCase()} ${i + 1}`} list={items} index={i} setList={setItems} />
        </div>
      ))}
      <Add onClick={() => setItems([...items, { text: '', refs: [] }])}>{item}</Add>
    </fieldset>
  )
}

function ConceptsEditor({ ids, setIds }: { ids: string[]; setIds: (ids: string[]) => void }) {
  const label = useId()
  const catalog = useQuery(catalogQuery)
  return (
    <div className={css.field}>
      <span id={label}>Estruturas (abrem no laboratório 3D, com a ficha)</span>
      <ul className={ad.picked}>
        {ids.map((id) => {
          const concept = catalog.data?.concepts.find((c) => c.id === id)
          return (
            <li key={id}>
              <span>{concept ? <ConceptName concept={concept} /> : id}</span>
              <button type="button" className={ad.inline} onClick={() => setIds(ids.filter((x) => x !== id))}>
                tirar
              </button>
            </li>
          )
        })}
      </ul>
      <ConceptSearch labelledBy={label} onPick={(id) => !ids.includes(id) && setIds([...ids, id])} />
    </div>
  )
}

/* Caso */

export function CaseEditor({ body, setBody }: { body: CaseBody; setBody: (body: CaseBody) => void }) {
  const { steps } = body
  const setSteps = (next: CaseStep[]) => setBody({ ...body, steps: next })
  return (
    <>
      <fieldset className={cl.group}>
        <legend>De onde vem a história</legend>
        <label className={ad.check}>
          <input
            type="radio"
            name="origem-do-caso"
            checked={body.origin === 'FICTICIO'}
            onChange={() => setBody({ ...body, origin: 'FICTICIO' })}
          />
          Fictícia, inventada para estudo
        </label>
        <label className={ad.check}>
          <input
            type="radio"
            name="origem-do-caso"
            checked={body.origin === 'RELATO'}
            onChange={() => setBody({ ...body, origin: 'RELATO' })}
          />
          Tirada de um relato de caso publicado
        </label>
        {body.origin === 'RELATO' && (
          <RefsBox refs={body.originRefs} setRefs={(originRefs) => setBody({ ...body, originRefs })} />
        )}
      </fieldset>
      {steps.map((step, i) => (
        <StepEditor
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          key={i}
          step={step}
          position={i + 1}
          fictional={body.origin !== 'RELATO'}
          setStep={(change) => setSteps(replace(steps, i, change))}
          actions={<RowActions name={`etapa ${i + 1}`} list={steps} index={i} setList={setSteps} />}
        />
      ))}
      <Add
        onClick={() =>
          setSteps([
            ...steps,
            {
              id: '',
              stage: STAGES[Math.min(steps.length + 1, STAGES.length - 1)] ?? 'ANAMNESE',
              title: '',
              facts: [],
              conceptIds: [],
            },
          ])
        }
      >
        Etapa
      </Add>
      <CitedEditor
        legend="Fechamento: o que fica do caso (aparece só no fim)"
        item="Conclusão"
        items={body.closing}
        setItems={(closing) => setBody({ ...body, closing })}
      />
    </>
  )
}

function StepEditor(props: {
  step: CaseStep
  position: number
  fictional: boolean
  setStep: (change: Partial<CaseStep>) => void
  actions: ReactNode
}) {
  const { step, position, fictional, setStep, actions } = props
  const setFacts = (facts: CaseFact[]) => setStep({ facts })
  return (
    <fieldset className={cl.group}>
      <legend>Etapa {position}</legend>
      <label className={css.field}>
        <span>Momento</span>
        <select
          className={cl.input}
          value={step.stage}
          onChange={(e) => setStep({ stage: e.target.value as CaseStage })}
        >
          {STAGES.map((s) => (
            <option key={s} value={s}>
              {STAGE_LABELS[s]}
            </option>
          ))}
        </select>
      </label>
      <Text label="Título da etapa (opcional)" value={step.title} onChange={(title) => setStep({ title })} />
      <fieldset className={cl.nested}>
        <legend>O que a etapa revela</legend>
        {step.facts.map((fact, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          <div key={i} className={ad.itemBox}>
            <Text
              label={`Informação ${i + 1}`}
              long
              value={fact.text}
              onChange={(text) => setFacts(replace(step.facts, i, { text }))}
            />
            {(fictional || fact.invented) && (
              <label className={ad.check}>
                <input
                  type="checkbox"
                  checked={fact.invented}
                  onChange={(e) => setFacts(replace(step.facts, i, { invented: e.target.checked }))}
                />
                Dado inventado para a história (aparece marcado como fictício)
              </label>
            )}
            {!fact.invented && (
              <RefsBox refs={fact.refs} setRefs={(refs) => setFacts(replace(step.facts, i, { refs }))} />
            )}
            <RowActions name={`informação ${i + 1}`} list={step.facts} index={i} setList={setFacts} />
          </div>
        ))}
        <Add onClick={() => setFacts([...step.facts, { text: '', invented: fictional, refs: [] }])}>
          Informação
        </Add>
      </fieldset>
      {step.decision ? (
        <DecisionEditor
          decision={step.decision}
          setDecision={(decision) => setStep({ decision })}
          onRemove={() => setStep({ decision: null })}
        />
      ) : (
        <Add
          onClick={() =>
            setStep({ decision: { question: '', multiple: false, options: [emptyOption(), emptyOption()] } })
          }
        >
          Decisão
        </Add>
      )}
      <ConceptsEditor ids={step.conceptIds} setIds={(conceptIds) => setStep({ conceptIds })} />
      {actions}
    </fieldset>
  )
}

const emptyOption = (): CaseOption => ({ key: '', text: '', feedback: '', refs: [] })

function DecisionEditor(props: {
  decision: CaseDecision
  setDecision: (decision: CaseDecision) => void
  onRemove: () => void
}) {
  const { decision, setDecision, onRemove } = props
  const { options } = decision
  const setOptions = (next: CaseOption[]) => setDecision({ ...decision, options: next })
  return (
    <fieldset className={cl.nested}>
      <legend>Decisão de quem estuda</legend>
      <Text
        label="Pergunta"
        long
        value={decision.question}
        onChange={(question) => setDecision({ ...decision, question })}
      />
      <label className={ad.check}>
        <input
          type="checkbox"
          checked={decision.multiple}
          onChange={(e) => setDecision({ ...decision, multiple: e.target.checked })}
        />
        Pode escolher mais de uma
      </label>
      {options.map((option, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
        <fieldset key={i} className={cl.group}>
          <legend>Opção {letter(i)}</legend>
          <Text
            label="Texto da opção"
            value={option.text}
            long
            onChange={(text) => setOptions(replace(options, i, { text }))}
          />
          <label className={css.field}>
            <span>Avaliação</span>
            <select
              className={cl.input}
              value={option.rating ?? ''}
              onChange={(e) =>
                setOptions(replace(options, i, { rating: (e.target.value || null) as ChoiceRating | null }))
              }
            >
              <option value="">Escolha</option>
              {RATINGS.map((r) => (
                <option key={r} value={r}>
                  {RATING_LABELS[r]}
                </option>
              ))}
            </select>
          </label>
          <Text
            label="Por quê (com a fonte)"
            long
            value={option.feedback}
            onChange={(feedback) => setOptions(replace(options, i, { feedback }))}
          />
          <RefsBox refs={option.refs} setRefs={(refs) => setOptions(replace(options, i, { refs }))} />
          <Text
            label="O que acontece na simulação (opcional)"
            long
            value={option.consequence ?? ''}
            onChange={(consequence) => setOptions(replace(options, i, { consequence: consequence || null }))}
          />
          <RowActions name={`opção ${letter(i)}`} list={options} index={i} setList={setOptions} />
        </fieldset>
      ))}
      <Add onClick={() => setOptions([...options, emptyOption()])}>Opção</Add>
      <div>
        <button type="button" className={css.danger} onClick={onRemove}>
          Tirar a decisão desta etapa
        </button>
      </div>
    </fieldset>
  )
}

/* Protocolo */

function EvidenceEditor(props: {
  legend: string
  evidence: Evidence
  setEvidence: (evidence: Evidence) => void
}) {
  const { legend, evidence, setEvidence } = props
  const set = (change: Partial<Evidence>) => setEvidence({ ...evidence, ...change })
  return (
    <fieldset className={cl.nested}>
      <legend>{legend}</legend>
      <label className={css.field}>
        <span>O que a fonte diz da evidência</span>
        <select
          className={cl.input}
          value={evidence.level ?? ''}
          onChange={(e) => set({ level: (e.target.value || null) as EvidenceLevel | null })}
        >
          <option value="">Escolha</option>
          {EVIDENCES.map((level) => (
            <option key={level} value={level}>
              {EVIDENCE_LABELS[level]}
            </option>
          ))}
        </select>
      </label>
      <Text
        label="Grau como a fonte escreve (opcional)"
        value={evidence.grade ?? ''}
        onChange={(grade) => set({ grade: grade || null })}
      />
      <Text
        label="O que a fonte ressalva (opcional)"
        long
        value={evidence.note ?? ''}
        onChange={(note) => set({ note: note || null })}
      />
      <RefsBox refs={evidence.refs} setRefs={(refs) => set({ refs })} />
    </fieldset>
  )
}

export function ProtocolEditor(props: { body: ProtocolBody; setBody: (body: ProtocolBody) => void }) {
  const { body, setBody } = props
  const sources = useQuery(sourcesQuery)
  const set = (change: Partial<ProtocolBody>) => setBody({ ...body, ...change })
  const setPhases = (phases: ProtocolPhase[]) => set({ phases })
  const condition = body.condition ?? { text: '', refs: [] }
  return (
    <>
      <fieldset className={cl.group}>
        <legend>De onde vem</legend>
        <label className={css.field}>
          <span>Diretriz ou fonte principal</span>
          <select
            className={cl.input}
            value={body.guidelineId ?? ''}
            onChange={(e) => set({ guidelineId: e.target.value || null })}
          >
            <option value="">Escolha</option>
            {(sources.data ?? [])
              .filter((s) => s.type !== 'MODELO_3D')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}
                </option>
              ))}
          </select>
        </label>
        <Text
          label="Condição e contexto que a fonte descreve"
          long
          value={condition.text}
          onChange={(text) => set({ condition: { ...condition, text } })}
        />
        <RefsBox refs={condition.refs} setRefs={(refs) => set({ condition: { ...condition, refs } })} />
        <EvidenceEditor
          legend="Força da evidência do protocolo"
          evidence={body.evidence}
          setEvidence={(evidence) => set({ evidence })}
        />
      </fieldset>
      <fieldset className={cl.group}>
        <legend>Contraindicações e cuidados</legend>
        <CitedEditor
          legend="Contraindicações"
          item="Contraindicação"
          items={body.contraindications}
          setItems={(contraindications) => set({ contraindications })}
        />
        {body.contraindications.length === 0 && (
          <label className={ad.check}>
            <input
              type="checkbox"
              checked={body.contraindicationsMissing}
              onChange={(e) => set({ contraindicationsMissing: e.target.checked })}
            />
            Conferi: a fonte não traz contraindicações
          </label>
        )}
        <CitedEditor
          legend="Precauções"
          item="Precaução"
          items={body.precautions}
          setItems={(precautions) => set({ precautions })}
        />
        <CitedEditor
          legend="Sinais para interromper"
          item="Sinal"
          items={body.stop}
          setItems={(stop) => set({ stop })}
        />
        <CitedEditor
          legend="Quem entra e quem não entra"
          item="Critério"
          items={body.criteria}
          setItems={(criteria) => set({ criteria })}
        />
      </fieldset>
      {body.phases.map((phase, i) => (
        <PhaseEditor
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          key={i}
          phase={phase}
          position={i + 1}
          setPhase={(change) => setPhases(replace(body.phases, i, change))}
          actions={<RowActions name={`fase ${i + 1}`} list={body.phases} index={i} setList={setPhases} />}
        />
      ))}
      <Add
        onClick={() =>
          setPhases([
            ...body.phases,
            { id: '', name: '', goals: [], exercises: [], advance: [], advanceMissing: false },
          ])
        }
      >
        Fase
      </Add>
    </>
  )
}

function PhaseEditor(props: {
  phase: ProtocolPhase
  position: number
  setPhase: (change: Partial<ProtocolPhase>) => void
  actions: ReactNode
}) {
  const { phase, position, setPhase, actions } = props
  const setExercises = (exercises: ProtocolExercise[]) => setPhase({ exercises })
  return (
    <fieldset className={cl.group}>
      <legend>Fase {position}</legend>
      <Text label="Nome da fase" value={phase.name} onChange={(name) => setPhase({ name })} />
      <CitedEditor
        legend="Objetivos da fase"
        item="Objetivo"
        items={phase.goals}
        setItems={(goals) => setPhase({ goals })}
      />
      {phase.exercises.map((exercise, i) => (
        <ExerciseEditor
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          key={i}
          exercise={exercise}
          position={i + 1}
          setExercise={(change) => setExercises(replace(phase.exercises, i, change))}
          actions={
            <RowActions name={`exercício ${i + 1}`} list={phase.exercises} index={i} setList={setExercises} />
          }
        />
      ))}
      <Add
        onClick={() =>
          setExercises([
            ...phase.exercises,
            { id: '', name: '', parameters: [], evidence: { refs: [] }, conceptIds: [] },
          ])
        }
      >
        Exercício
      </Add>
      <CitedEditor
        legend="Critério para avançar"
        item="Critério de avanço"
        items={phase.advance}
        setItems={(advance) => setPhase({ advance })}
      />
      {phase.advance.length === 0 && (
        <label className={ad.check}>
          <input
            type="checkbox"
            checked={phase.advanceMissing}
            onChange={(e) => setPhase({ advanceMissing: e.target.checked })}
          />
          Conferi: a fonte não define critério para avançar
        </label>
      )}
      {actions}
    </fieldset>
  )
}

function ExerciseEditor(props: {
  exercise: ProtocolExercise
  position: number
  setExercise: (change: Partial<ProtocolExercise>) => void
  actions: ReactNode
}) {
  const { exercise, position, setExercise, actions } = props
  const { parameters } = exercise
  const setParameters = (next: ExerciseParameter[]) => setExercise({ parameters: next })
  const videos = useQuery({
    queryKey: ['content', 'videos'],
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/videos')),
  })
  const unused = PARAMETERS.find((kind) => !parameters.some((p) => p.kind === kind)) ?? 'EXECUCAO'
  return (
    <fieldset className={cl.group}>
      <legend>Exercício {position}</legend>
      <Text label="Nome do exercício" value={exercise.name} onChange={(name) => setExercise({ name })} />
      <fieldset className={cl.nested}>
        <legend>Parâmetros (só os que a fonte traz)</legend>
        {parameters.map((p, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          <div key={i} className={ad.itemBox}>
            <label className={css.field}>
              <span>Parâmetro {i + 1}</span>
              <select
                className={cl.input}
                value={p.kind}
                onChange={(e) =>
                  setParameters(replace(parameters, i, { kind: e.target.value as ParameterKind }))
                }
              >
                {PARAMETERS.map((kind) => (
                  <option key={kind} value={kind}>
                    {PARAMETER_LABELS[kind]}
                  </option>
                ))}
              </select>
            </label>
            <Text
              label={`O que a fonte diz: ${PARAMETER_LABELS[p.kind].toLowerCase()}`}
              value={p.text}
              long
              onChange={(text) => setParameters(replace(parameters, i, { text }))}
            />
            <RefsBox refs={p.refs} setRefs={(refs) => setParameters(replace(parameters, i, { refs }))} />
            <RowActions name={`parâmetro ${i + 1}`} list={parameters} index={i} setList={setParameters} />
          </div>
        ))}
        <Add onClick={() => setParameters([...parameters, { kind: unused, text: '', refs: [] }])}>
          Parâmetro
        </Add>
      </fieldset>
      <EvidenceEditor
        legend="Força da evidência do exercício"
        evidence={exercise.evidence}
        setEvidence={(evidence) => setExercise({ evidence })}
      />
      <ConceptsEditor ids={exercise.conceptIds} setIds={(conceptIds) => setExercise({ conceptIds })} />
      <label className={css.field}>
        <span>Vídeo do app (opcional)</span>
        <select
          className={cl.input}
          value={exercise.videoId ?? ''}
          onChange={(e) => setExercise({ videoId: e.target.value || null })}
        >
          <option value="">Nenhum</option>
          {(videos.data ?? []).map(({ video }) => (
            <option key={video.id} value={video.id}>
              {video.title}
              {video.state !== 'PUBLICADO' && ' (fora do ar)'}
            </option>
          ))}
        </select>
      </label>
      {actions}
    </fieldset>
  )
}

/* Vínculos com o que já existe */

export function LinksEditor(props: {
  itemId: string
  links: ClinicalLinks
  setLinks: (links: ClinicalLinks) => void
}) {
  const { itemId, links, setLinks } = props
  const questions = useQuery({
    queryKey: ['content', 'questions'],
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/questions')),
  })
  const diagrams = useQuery({
    queryKey: ['content', 'diagrams'],
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/diagrams')),
  })
  const cases = useQuery({
    queryKey: ['content', 'clinical', 'CASO'],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/clinical', { params: { query: { kind: 'CASO' } } })),
  })
  const protocols = useQuery({
    queryKey: ['content', 'clinical', 'PROTOCOLO'],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/clinical', { params: { query: { kind: 'PROTOCOLO' } } })),
  })
  const onAir = (x: { archived: boolean; publishedNumber?: number | null }) =>
    !x.archived && Boolean(x.publishedNumber)
  const items = [...(cases.data ?? []), ...(protocols.data ?? [])].filter((x) => x.id !== itemId)
  return (
    <fieldset className={cl.group}>
      <legend>Continuar o estudo</legend>
      <p className={css.hint}>
        Aparece no fim do caso e do protocolo, só com o que estiver no ar. Em caso, só depois de terminar.
      </p>
      <Picker
        label="Questões do banco"
        ids={links.questionIds}
        options={(questions.data ?? []).map((x) => ({
          id: x.id,
          name: x.stem || 'sem enunciado',
          on: onAir(x),
        }))}
        setIds={(questionIds) => setLinks({ ...links, questionIds })}
      />
      <Picker
        label="Mapas e linhas do tempo"
        ids={links.diagramIds}
        options={(diagrams.data ?? []).map((x) => ({ id: x.id, name: x.title, on: onAir(x) }))}
        setIds={(diagramIds) => setLinks({ ...links, diagramIds })}
      />
      <Picker
        label="Casos e protocolos"
        ids={links.itemIds}
        options={items.map((x) => ({
          id: x.id,
          name: `${x.kind === 'CASO' ? 'Caso' : 'Protocolo'}: ${x.title}`,
          on: onAir(x),
        }))}
        setIds={(itemIds) => setLinks({ ...links, itemIds })}
      />
    </fieldset>
  )
}

function Picker(props: {
  label: string
  ids: string[]
  options: { id: string; name: string; on: boolean }[]
  setIds: (ids: string[]) => void
}) {
  const { label, ids, options, setIds } = props
  const name = (o: { name: string; on: boolean }) => `${o.name}${o.on ? '' : ' (fora do ar)'}`
  const free = options.filter((o) => !ids.includes(o.id))
  return (
    <div className={css.field}>
      <label className={css.field}>
        <span>{label}</span>
        <select
          className={cl.input}
          value=""
          disabled={free.length === 0}
          onChange={(e) => e.target.value && setIds([...ids, e.target.value])}
        >
          <option value="">{free.length === 0 ? 'Nada para ligar' : 'Ligar…'}</option>
          {free.map((o) => (
            <option key={o.id} value={o.id}>
              {name(o)}
            </option>
          ))}
        </select>
      </label>
      <ul className={ad.picked}>
        {ids.map((id) => {
          const option = options.find((o) => o.id === id)
          return (
            <li key={id}>
              <span>{option ? name(option) : 'Item que não existe mais'}</span>
              <button type="button" className={ad.inline} onClick={() => setIds(ids.filter((x) => x !== id))}>
                tirar
              </button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
