import { useQuery } from '@tanstack/react-query'
import { Star, X } from 'lucide-react'
import { Fragment } from 'react'
import {
  type Catalog,
  type Concept,
  fichaQuery,
  type Landmark,
  meQuery,
  quizOverviewQuery,
} from '../../api/client'
import { Link } from '../../nav'
import { FICHA_FIELDS } from '../../pages/admin/fields'
import { LinkedText } from '../../ui/LinkedText'
import { Citation, ConceptName, EditorialBadge, Skeleton } from '../../ui/parts'
import { displayName, modelBones, systemOfConcept } from '../anatomy'
import { type AttachmentKind, groupAttachments } from '../attachments'
import { useLab, useLabPrefs } from '../store'
import { areaName, systemColor, systemName } from '../systems'
import css from './Panels.module.css'
import { Pill, Swatch, Tool } from './parts'

interface DetailProps {
  concept: Concept
  catalog: Catalog
  byId: ReadonlyMap<string, Concept>
  kinds: ReadonlyMap<string, AttachmentKind>
  onFrame: () => void
}

const SIDE_WORDS = { DIREITO: 'lado direito', ESQUERDO: 'lado esquerdo' } as const

/** Painel da direita com uma estrutura escolhida. */
export function Detail({ concept, catalog, byId, kinds, onFrame }: DetailProps) {
  const lab = useLab()
  const favorite = useLabPrefs((state) => state.favorites.includes(concept.id))
  const toggleFavorite = useLabPrefs((state) => state.toggleFavorite)
  const ficha = useQuery(fichaQuery(concept.id))
  const system = systemOfConcept(concept)
  const { text, lang } = displayName(concept)
  const paired = new Set(concept.structures.map((s) => s.side)).size > 1
  // "Ligamento anular" não acrescenta nada a quem já lê "Ligamento anular do rádio".
  const others = concept.otherNames.filter((name) => !text.startsWith(name))
  const attached = catalog.attachments.filter((a) => a.muscleId === concept.id || a.boneId === concept.id)

  return (
    <section className={css.detail} aria-label="Estrutura escolhida">
      <p className={css.where}>
        <Swatch color={systemColor(system)} /> {systemName(system)}
        {concept.areas[0] && ` · ${areaName(concept.areas[0])}`}
        <button
          type="button"
          className={css.star}
          aria-pressed={favorite}
          aria-label={favorite ? 'Tirar das favoritas' : 'Pôr nas favoritas'}
          onClick={() => toggleFavorite(concept.id)}
        >
          <Star size={20} aria-hidden="true" />
        </button>
        <button
          type="button"
          className={css.star}
          aria-label="Fechar estrutura"
          onClick={() => lab.select(undefined)}
        >
          <X size={20} aria-hidden="true" />
        </button>
      </p>
      <h2>
        <ConceptName concept={concept} />
      </h2>
      <p className={css.latin}>
        {concept.latinName && lang !== 'la' && <i lang="la">{concept.latinName}</i>}
        {concept.latinName && lang !== 'la' && lab.side && ' · '}
        {lab.side && SIDE_WORDS[lab.side]}
      </p>
      {others.length > 0 && <p className={css.note}>Também: {others.join(', ')}.</p>}

      {paired && (
        <fieldset className={css.sides}>
          <legend className="sr-only">Lado</legend>
          <Pill pressed={!lab.side} onClick={() => lab.setSide(undefined)}>
            Ambos
          </Pill>
          <Pill pressed={lab.side === 'DIREITO'} onClick={() => lab.setSide('DIREITO')}>
            Direito
          </Pill>
          <Pill pressed={lab.side === 'ESQUERDO'} onClick={() => lab.setSide('ESQUERDO')}>
            Esquerdo
          </Pill>
        </fieldset>
      )}
      <div className={css.grid2}>
        <Tool onClick={onFrame}>Enquadrar</Tool>
        <Tool pressed={lab.isolated} onClick={() => lab.toggle('isolated')}>
          Isolar
        </Tool>
        <Tool onClick={() => lab.hide(concept.id)}>Esconder</Tool>
        {ficha.data && (
          <Link
            to="/estudar/leitura"
            search={{ estrutura: concept.id }}
            className={css.tool}
            data-strong="true"
          >
            Ficha completa
          </Link>
        )}
      </div>

      <Ficha concept={concept} />
      <Attachments concept={concept} attached={attached} byId={byId} kinds={kinds} />
      <Landmarks bone={concept} byId={byId} />
      <Practice conceptId={concept.id} />
      <Origin concept={concept} />
    </section>
  )
}

/** Ficha publicada: só o que passou por conferência aparece aqui, com a fonte de cada campo. */
function Ficha({ concept }: { concept: Concept }) {
  const ficha = useQuery(fichaQuery(concept.id))
  const me = useQuery(meQuery)
  const editor = me.data?.permissions.includes('conteudo:publicar')
  if (ficha.isPending) return <Skeleton lines={3} label="Carregando a ficha" />
  if (!ficha.data) {
    return (
      <p className={css.note}>
        Ainda não há ficha publicada desta estrutura.{' '}
        {editor && (
          <Link to="/admin/conteudo" search={{ estrutura: concept.id }}>
            Criar ou ver em Conteúdo
          </Link>
        )}
      </p>
    )
  }
  const { fields, references } = ficha.data
  return (
    <section aria-label="Ficha">
      <dl className={css.facts}>
        {FICHA_FIELDS.filter(([key]) => fields[key]).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              <LinkedText text={fields[key] ?? ''} except={concept.id} />
              {references
                .filter((r) => r.field === key)
                .map((r) => (
                  <span key={`${r.sourceId}-${r.pageStart}`} className={css.cite}>
                    <Citation sourceId={r.sourceId} page={r.pageStart} end={r.pageEnd} />
                  </span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
      {editor && (
        <Link to="/admin/conteudo" search={{ estrutura: concept.id }} className={css.cite}>
          Editar a ficha
        </Link>
      )}
    </section>
  )
}

/** Músculo: os ossos em que se prende. Osso: os músculos que se prendem nele. */
function Attachments(props: {
  concept: Concept
  attached: Catalog['attachments']
  byId: ReadonlyMap<string, Concept>
  kinds: ReadonlyMap<string, AttachmentKind>
}) {
  const { concept, attached, byId, kinds } = props
  const select = useLab((state) => state.select)
  if (!attached.length) return null
  const muscle = attached[0]?.muscleId === concept.id
  const groups = groupAttachments(attached, kinds, muscle ? 'boneId' : 'muscleId')
  const rows = [
    ['origem', muscle ? 'Origem' : 'Origem de', groups.origem],
    ['insercao', muscle ? 'Inserção' : 'Inserção de', groups.insercao],
    ['fixacao', muscle ? 'Também se prende em' : 'Também se prendem', groups.fixacao],
  ] as const
  return (
    <section className={css.group}>
      <h3>{muscle ? 'Ossos de fixação' : 'Músculos que se fixam aqui'}</h3>
      <dl className={css.facts}>
        {rows
          .filter(([, , ids]) => ids.length)
          .map(([kind, label, ids]) => (
            <div key={kind}>
              <dt>
                <span className={css.dot} data-kind={kind} aria-hidden="true" /> {label}
              </dt>
              <dd>
                {ids.map((id, index) => {
                  const other = byId.get(id)
                  return (
                    <Fragment key={id}>
                      {index > 0 && ', '}
                      <button type="button" className={css.inline} onClick={() => select(id)}>
                        {other ? displayName(other).text : id}
                      </button>
                    </Fragment>
                  )
                })}
              </dd>
            </div>
          ))}
      </dl>
      {groups.fixacao.length > 0 && (
        <p className={css.note}>
          {muscle
            ? 'O modelo mostra o lugar; a ficha ainda não diz'
            : 'O modelo mostra o lugar; falta ficha que diga'}{' '}
          se é origem ou inserção.
        </p>
      )}
    </section>
  )
}

/** Acidentes do osso. Os que o modelo marca são botões e levam a câmera; os outros ficam só como nome. */
function Landmarks({ bone, byId }: { bone: Concept; byId: ReadonlyMap<string, Concept> }) {
  const active = useLab((state) => state.landmark)
  const setLandmark = useLab((state) => state.setLandmark)
  const select = useLab((state) => state.select)
  const models = modelBones(bone).flatMap((id) => byId.get(id) ?? [])
  if (!bone.landmarks.length && !models.length) return null
  const marked = bone.landmarks.filter((l) => l.at)
  const named = bone.landmarks.filter((l) => !l.at)
  return (
    <section className={css.group} aria-label="Acidentes ósseos">
      <h3>Acidentes ósseos {bone.landmarks.length > 0 && `(${bone.landmarks.length})`}</h3>
      {marked.length > 0 && (
        <ul className={css.landmarks}>
          {marked.map((landmark) => (
            <li key={landmark.id}>
              <button
                type="button"
                aria-pressed={landmark.id === active}
                onClick={() => setLandmark(landmark.id === active ? undefined : landmark.id)}
              >
                <span className={css.dot} aria-hidden="true" /> {landmark.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      {named.length > 0 && (
        <p className={css.note}>
          {marked.length > 0 ? 'Sem ponto no modelo 3D: ' : 'O modelo 3D não marca o lugar destes: '}
          {named.map((l) => l.name).join('; ')}.
        </p>
      )}
      {models.length > 0 && (
        <p className={css.note}>
          Os comuns a todo o grupo estão marcados em{' '}
          {models.map((model, i) => (
            <Fragment key={model.id}>
              {i > 0 && ' e '}
              <button type="button" className={css.inline} onClick={() => select(model.id)}>
                {displayName(model).text}
              </button>
            </Fragment>
          ))}
          .
        </p>
      )}
      <LandmarkSource landmarks={bone.landmarks} />
    </section>
  )
}

/** Os acidentes de um osso vêm seguidos na mesma lista: uma citação serve a todos. */
function LandmarkSource({ landmarks }: { landmarks: Landmark[] }) {
  const [first] = landmarks
  if (!first) return null
  const pages = landmarks.map((l) => l.page)
  return (
    <p className={css.cite}>
      <Citation sourceId={first.sourceId} page={Math.min(...pages)} end={Math.max(...pages)} />
    </p>
  )
}

/** Leva às questões desta estrutura, quando há. Só com conta: a resposta fica guardada. */
function Practice({ conceptId }: { conceptId: string }) {
  const me = useQuery(meQuery)
  const overview = useQuery({ ...quizOverviewQuery({ estrutura: conceptId }), enabled: Boolean(me.data) })
  const count = overview.data?.available ?? 0
  if (!count) return null
  return (
    <Link to="/questoes" search={{ estrutura: conceptId }} className={css.tool}>
      {count === 1 ? 'Praticar 1 questão' : `Praticar ${count} questões`}
    </Link>
  )
}

/** De onde vêm o nome e, quando é de outra fonte, a peça. */
function Origin({ concept }: { concept: Concept }) {
  const cited = concept.portugueseName
  return (
    <div className={css.origin}>
      {cited ? (
        <p>
          Nome: <Citation sourceId={cited.sourceId} page={cited.page} />{' '}
          <EditorialBadge state={cited.state} />
        </p>
      ) : (
        <p>As fontes do acervo ainda não dão um nome em português para esta estrutura.</p>
      )}
      {concept.modelSourceId && (
        <p>
          Peça 3D:{' '}
          <Link to="/acervo" hash={concept.modelSourceId}>
            Atlas Anatômico Humano
          </Link>
          . Pode ser esquemática: mostra o lugar, não a medida.
        </p>
      )}
    </div>
  )
}
