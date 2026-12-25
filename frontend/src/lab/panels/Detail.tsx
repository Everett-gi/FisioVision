import { useQuery } from '@tanstack/react-query'
import { Star, X } from 'lucide-react'
import { Fragment } from 'react'
import {
  type Catalog,
  type Concept,
  fichaQuery,
  meQuery,
  type PublishedFicha,
  quizOverviewQuery,
} from '../../api/client'
import { Link } from '../../nav'
import { FICHA_FIELDS } from '../../pages/admin/fields'
import { FichaNotes } from '../../ui/FichaNotes'
import { LinkedText } from '../../ui/LinkedText'
import { Citation, ConceptName, EditorialBadge, Skeleton } from '../../ui/parts'
import { useSourcesPref } from '../../ui/sources'
import { displayName, isBone, systemOfConcept } from '../anatomy'
import { type AttachmentKind, groupAttachments } from '../attachments'
import { useLab, useLabPrefs } from '../store'
import { areaName, systemColor, systemName } from '../systems'
import css from './Panels.module.css'
import { Fold, Pill, Swatch, Tool } from './parts'

interface DetailProps {
  concept: Concept
  catalog: Catalog
  byId: ReadonlyMap<string, Concept>
  kinds: ReadonlyMap<string, AttachmentKind>
}

const SIDE_WORDS = { DIREITO: 'lado direito', ESQUERDO: 'lado esquerdo' } as const

/** Painel da direita com uma estrutura escolhida. */
export function Detail({ concept, catalog, byId, kinds }: DetailProps) {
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
      <div className={css.actions}>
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
            Ler a ficha
          </Link>
        )}
      </div>

      <div>
        <Ficha concept={concept} />
        <Attachments concept={concept} attached={attached} byId={byId} kinds={kinds} />
        <Landmarks bone={concept} />
        <Sources concept={concept} references={ficha.data?.references ?? []} />
      </div>
      <Practice conceptId={concept.id} />
    </section>
  )
}

/** Ficha publicada: só o que passou por conferência aparece aqui. De onde veio cada campo fica em Fontes. */
function Ficha({ concept }: { concept: Concept }) {
  const ficha = useQuery(fichaQuery(concept.id))
  const me = useQuery(meQuery)
  const open = useLabPrefs((state) => state.folds.ficha ?? false)
  const setFold = useLabPrefs((state) => state.setFold)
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
  const { fields } = ficha.data
  return (
    <Fold title="Ficha" open={open} onToggle={(next) => setFold('ficha', next)}>
      <dl className={css.facts}>
        {FICHA_FIELDS.filter(([key]) => fields[key]).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              <LinkedText text={fields[key] ?? ''} except={concept.id} />
            </dd>
          </div>
        ))}
      </dl>
      <FichaNotes ficha={ficha.data} />
      {editor && (
        <Link to="/admin/conteudo" search={{ estrutura: concept.id }} className={css.cite}>
          Editar a ficha
        </Link>
      )}
    </Fold>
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
  const open = useLabPrefs((state) => state.folds.fixacoes ?? false)
  const setFold = useLabPrefs((state) => state.setFold)
  if (!attached.length) return null
  const muscle = attached[0]?.muscleId === concept.id
  const groups = groupAttachments(attached, kinds, muscle ? 'boneId' : 'muscleId')
  const rows = [
    ['origem', muscle ? 'Origem' : 'Origem de', groups.origem],
    ['insercao', muscle ? 'Inserção' : 'Inserção de', groups.insercao],
    ['fixacao', muscle ? 'Também se prende em' : 'Também se prendem', groups.fixacao],
  ] as const
  return (
    <Fold
      title={muscle ? 'Ossos de fixação' : 'Músculos que se fixam aqui'}
      count={new Set(rows.flatMap(([, , ids]) => ids)).size}
      open={open}
      onToggle={(next) => setFold('fixacoes', next)}
    >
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
    </Fold>
  )
}

/** Acidentes do osso. Cada um é um botão que mostra ou esconde o ponto; sem ponto no modelo, fica só o nome. */
function Landmarks({ bone }: { bone: Concept }) {
  const points = useLab((state) => state.points)
  const togglePoint = useLab((state) => state.togglePoint)
  const showPoints = useLab((state) => state.showPoints)
  const kept = useLabPrefs((state) => state.folds.acidentes ?? false)
  const setFold = useLabPrefs((state) => state.setFold)
  if (!bone.landmarks.length) {
    return isBone(bone) ? (
      <p className={css.note}>A terminologia anatômica não dá nome a acidentes deste osso.</p>
    ) : null
  }
  const marked = bone.landmarks.filter((l) => l.at)
  const named = bone.landmarks.filter((l) => !l.at)
  return (
    <Fold
      title="Acidentes ósseos"
      count={bone.landmarks.length}
      open={kept}
      onToggle={(next) => setFold('acidentes', next)}
    >
      {marked.length > 1 && (
        <div className={css.pointTools}>
          <Tool onClick={() => showPoints(marked.map((l) => l.id))} disabled={points.size === marked.length}>
            Mostrar todos
          </Tool>
          <Tool onClick={() => showPoints([])} disabled={points.size === 0}>
            Esconder todos
          </Tool>
        </div>
      )}
      {marked.length > 0 && (
        <ul className={css.landmarks}>
          {marked.map((landmark) => (
            <li key={landmark.id}>
              <button
                type="button"
                aria-pressed={points.has(landmark.id)}
                onClick={() => togglePoint(landmark.id)}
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
    </Fold>
  )
}

/** De onde vem tudo que a ficha mostra: o nome, cada campo, os acidentes e a peça 3D. Num lugar só, e só se pedir. */
function Sources({ concept, references }: { concept: Concept; references: PublishedFicha['references'] }) {
  const { shown, toggle } = useSourcesPref()
  const name = concept.portugueseName
  const [landmark] = concept.landmarks
  // Os acidentes de um osso vêm seguidos na mesma lista: uma citação serve a todos.
  const pages = concept.landmarks.map((l) => l.page)
  return (
    <Fold title="Fontes" open={shown} onToggle={toggle}>
      <dl className={css.sources}>
        <div>
          <dt>Nome</dt>
          <dd>
            {name ? (
              <>
                <Citation sourceId={name.sourceId} page={name.page} /> <EditorialBadge state={name.state} />
              </>
            ) : (
              'As fontes do acervo ainda não dão um nome em português para esta estrutura.'
            )}
          </dd>
        </div>
        {FICHA_FIELDS.map(([key, label]) => {
          const own = references.filter((r) => r.field === key)
          return own.length > 0 ? (
            <div key={key}>
              <dt>{label}</dt>
              {own.map((r) => (
                <dd key={`${r.sourceId}-${r.pageStart}`}>
                  <Citation sourceId={r.sourceId} page={r.pageStart} end={r.pageEnd} />
                </dd>
              ))}
            </div>
          ) : null
        })}
        {landmark && (
          <div>
            <dt>Acidentes ósseos</dt>
            <dd>
              <Citation sourceId={landmark.sourceId} page={Math.min(...pages)} end={Math.max(...pages)} />
            </dd>
          </div>
        )}
        <div>
          <dt>Peça 3D</dt>
          <dd>
            {concept.modelSourceId ? (
              <>
                <Link to="/acervo" hash={concept.modelSourceId}>
                  Atlas Anatômico Humano
                </Link>
                , CC BY-SA. Pode ser esquemática: mostra o lugar, não a medida.
              </>
            ) : (
              <>
                <Link to="/acervo" hash="anatomed-modelos-3d">
                  Anatomed, Z-Anatomy e BodyParts3D
                </Link>
                , CC BY-SA
              </>
            )}
          </dd>
        </div>
      </dl>
    </Fold>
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
