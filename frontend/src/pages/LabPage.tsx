import { useQuery } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { Eye, EyeOff, Focus, Minus, Plus, ScanSearch, X } from 'lucide-react'
import { Component, type ReactNode, useCallback, useMemo, useRef, useState } from 'react'
import {
  type Catalog,
  type Concept,
  catalogQuery,
  fichaQuery,
  meQuery,
  regionsQuery,
  type Source,
  sourcesQuery,
} from '../api/client'
import { displayName, LAYERS, type LayerId, listConcepts, parseLayers, type View } from '../lab/anatomy'
import Stage, { type Angle, type StageHandle } from '../lab/Stage'
import { hasWebGL, useScenes } from '../lab/useScenes'
import type { LabSearch } from '../router'
import { Citation, ConceptName, EditorialBadge, Notice, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import { FICHA_FIELDS } from './admin/fields'
import { BodyFigure } from './BodyFigure'
import css from './LabPage.module.css'

const LAYER_NAMES: Record<LayerId, string> = {
  skeleton: 'Ossos',
  muscles: 'Músculos',
  joints: 'Articulações',
}
const ANGLES: [Angle, string][] = [
  ['frente', 'Frente'],
  ['costas', 'Costas'],
  ['direita', 'Lado direito'],
  ['esquerda', 'Lado esquerdo'],
]

export function LabPage() {
  const catalog = useQuery(catalogQuery)
  if (catalog.isPending) return <Skeleton lines={10} label="Carregando o laboratório" />
  if (catalog.isError) {
    return (
      <Notice title="Não consegui carregar o laboratório" retry={() => void catalog.refetch()}>
        Confira sua conexão.
      </Notice>
    )
  }
  return <Lab catalog={catalog.data} />
}

function Lab({ catalog }: { catalog: Catalog }) {
  const search = useSearch({ from: '/laboratorio' })
  const navigate = useNavigate({ from: '/laboratorio' })
  const regions = useQuery(regionsQuery)
  const [query, setQuery] = useState('')
  const [isolated, setIsolated] = useState(false)
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set())

  const layers = useMemo(() => parseLayers(search.camadas), [search.camadas])
  const selected = catalog.concepts.find((concept) => concept.id === search.estrutura)
  const view = useMemo<View>(
    () => ({ region: search.regiao, layers, selected: selected?.id, isolated, hidden }),
    [search.regiao, layers, selected, isolated, hidden],
  )
  const listed = useMemo(() => listConcepts(catalog.concepts, view, query), [catalog, view, query])

  const select = useCallback(
    (estrutura: string | undefined) => {
      if (!estrutura) setIsolated(false)
      void navigate({ search: (old: LabSearch) => ({ ...old, estrutura }), replace: true })
    },
    [navigate],
  )
  const setRegion = (regiao: string | undefined) =>
    void navigate({ search: (old: LabSearch) => ({ ...old, regiao, estrutura: undefined }), replace: true })
  const toggleLayer = (layer: LayerId) => {
    const next = layers.includes(layer) ? layers.filter((l) => l !== layer) : [...layers, layer]
    if (next.length)
      void navigate({ search: (old: LabSearch) => ({ ...old, camadas: next.join(',') }), replace: true })
  }
  const hide = (id: string) => {
    setHidden((old) => new Set(old).add(id))
    select(undefined)
  }

  return (
    <div className={css.lab}>
      <h1 className="sr-only">Laboratório 3D</h1>

      <StagePanel catalog={catalog} view={view} onSelect={select} />

      <div className={css.side}>
        {selected && (
          <Detail
            concept={selected}
            isolated={isolated}
            onIsolate={() => setIsolated((value) => !value)}
            onHide={() => hide(selected.id)}
            onClose={() => select(undefined)}
          />
        )}

        <section className={css.finder} aria-label="Encontrar estrutura">
          <fieldset className={css.choices}>
            <legend>Região</legend>
            <Choice pressed={!search.regiao} onClick={() => setRegion(undefined)}>
              Corpo todo
            </Choice>
            {regions.data?.map((region) => (
              <Choice
                key={region.id}
                pressed={search.regiao === region.id}
                onClick={() => setRegion(region.id)}
              >
                {region.name}
              </Choice>
            ))}
          </fieldset>
          <fieldset className={css.choices}>
            <legend>Camadas</legend>
            {LAYERS.map((layer) => (
              <Choice key={layer} pressed={layers.includes(layer)} onClick={() => toggleLayer(layer)}>
                {LAYER_NAMES[layer]}
              </Choice>
            ))}
          </fieldset>

          <label className={css.search}>
            <span>Buscar estrutura</span>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="úmero, deltoide, scapula"
              autoComplete="off"
              spellCheck={false}
            />
          </label>

          <div className={css.listHead}>
            <p aria-live="polite">
              {listed.length === 1 ? '1 estrutura' : `${listed.length} estruturas`}
              {search.regiao && layers.some((layer) => layer !== 'skeleton') && (
                <small>Com região escolhida, só entram músculos que as fontes situam nela.</small>
              )}
            </p>
            {hidden.size > 0 && (
              <button type="button" className={css.quiet} onClick={() => setHidden(new Set())}>
                <Eye size={18} aria-hidden="true" /> Mostrar {hidden.size} oculta{hidden.size > 1 && 's'}
              </button>
            )}
          </div>
          {listed.length === 0 ? (
            <p className={css.empty}>
              {query
                ? `Nada com “${query}” nesta região e nestas camadas. Tente o nome em latim ou escolha “Corpo todo”.`
                : 'Esta combinação de região e camada não tem estrutura. Ligue outra camada.'}
            </p>
          ) : (
            <ul className={css.list}>
              {listed.map((concept) => (
                <li key={concept.id}>
                  <button
                    type="button"
                    className={concept.id === selected?.id ? `${css.item} fita` : css.item}
                    aria-pressed={concept.id === selected?.id}
                    onClick={() => select(concept.id === selected?.id ? undefined : concept.id)}
                  >
                    <ConceptName concept={concept} />
                    {hidden.has(concept.id) && <EyeOff size={16} aria-label="oculta" />}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}

function Choice({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean
  onClick: () => void
  children: ReactNode
}) {
  return (
    <button
      type="button"
      className={pressed ? `${css.choice} fita` : css.choice}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

interface StagePanelProps {
  catalog: Catalog
  view: View
  onSelect: (id: string | undefined) => void
}

function StagePanel({ catalog, view, onSelect }: StagePanelProps) {
  const [supported] = useState(hasWebGL)
  const stage = useRef<StageHandle>(null)
  // A estrutura escolhida por link precisa da camada dela, mesmo que o link não peça.
  const selectedLayer = catalog.concepts.find((c) => c.id === view.selected)?.structures[0]?.modelId
  const models = catalog.models.filter(
    (model) => view.layers.includes(model.id as LayerId) || model.id === selectedLayer,
  )
  const { scenes, loading, failed, retry } = useScenes(models, supported)
  const missing = models.some((model) => !model.available)

  const problem = !supported
    ? 'Este navegador não abre 3D. A lista abaixo tem as mesmas estruturas, com nome e fonte.'
    : missing
      ? 'O arquivo deste modelo 3D não está no servidor. A lista de estruturas continua funcionando.'
      : failed
        ? 'O modelo 3D não baixou. A lista de estruturas continua funcionando.'
        : undefined

  return (
    <section className={css.stage} aria-label="Modelo 3D">
      {scenes.length > 0 ? (
        <StageBoundary fallback={<StaticStage region={view.region} />}>
          <Stage ref={stage} scenes={scenes} concepts={catalog.concepts} view={view} onSelect={onSelect} />
        </StageBoundary>
      ) : (
        <StaticStage region={view.region} />
      )}

      {loading && (
        <p className={css.stageNote} role="status">
          Baixando o modelo 3D…
        </p>
      )}
      {problem && (
        <div className={css.stageNote} role="status">
          <p>{problem}</p>
          {failed && supported && !missing && (
            <button type="button" className={css.onStage} onClick={retry}>
              Tentar de novo
            </button>
          )}
        </div>
      )}

      {scenes.length > 0 && (
        <div className={css.controls} role="toolbar" aria-label="Câmera">
          {ANGLES.map(([angle, label]) => (
            <button
              key={angle}
              type="button"
              className={css.onStage}
              onClick={() => stage.current?.lookFrom(angle)}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            className={css.onStage}
            aria-label="Aproximar"
            onClick={() => stage.current?.zoom(1)}
          >
            <Plus size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={css.onStage}
            aria-label="Afastar"
            onClick={() => stage.current?.zoom(-1)}
          >
            <Minus size={20} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={css.onStage}
            aria-label="Enquadrar"
            onClick={() => stage.current?.frame()}
          >
            <ScanSearch size={20} aria-hidden="true" />
          </button>
        </div>
      )}
      <Credits sourceId={models[0]?.sourceId} />
    </section>
  )
}

const StaticStage = ({ region }: { region?: string }) => (
  <BodyFigure highlighted={region} className={css.static} />
)

/** Se a placa de vídeo cair no meio, some o 3D e fica a figura. O resto da página não percebe. */
class StageBoundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}

function Credits({ sourceId }: { sourceId?: string }) {
  const { data } = useQuery(sourcesQuery)
  const source: Source | undefined = data?.find((s) => s.id === sourceId)
  if (!source) return null
  return (
    <p className={css.credits}>
      Modelos:{' '}
      <Link to="/acervo" hash={source.id}>
        Anatomed, Z-Anatomy e BodyParts3D
      </Link>
      , {source.license}
    </p>
  )
}

interface DetailProps {
  concept: Concept
  isolated: boolean
  onIsolate: () => void
  onHide: () => void
  onClose: () => void
}

const SIDES = { ESQUERDO: 'esquerdo', DIREITO: 'direito', MEDIANO: 'mediano' } as const

function Detail({ concept, isolated, onIsolate, onHide, onClose }: DetailProps) {
  const cited = concept.portugueseName
  const sides = [...new Set(concept.structures.map((s) => SIDES[s.side]))]
  const { lang } = displayName(concept)
  return (
    <section className={css.detail} aria-label="Estrutura escolhida">
      <div className={css.detailHead}>
        <h2>
          <ConceptName concept={concept} />
        </h2>
        <button type="button" className={css.quiet} onClick={onClose} aria-label="Fechar estrutura">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
      {cited ? (
        <p className={css.cited}>
          <EditorialBadge state={cited.state} /> <Citation sourceId={cited.sourceId} page={cited.page} />
        </p>
      ) : (
        <p className={css.muted}>
          As fontes do acervo ainda não dão um nome em português para esta estrutura.
        </p>
      )}
      <dl className={css.names}>
        {concept.latinName && lang !== 'la' && (
          <div>
            <dt>Latim</dt>
            <dd lang="la">
              <i>{concept.latinName}</i>
            </dd>
          </div>
        )}
        {lang !== 'en' && (
          <div>
            <dt>Inglês</dt>
            <dd lang="en">{concept.englishName}</dd>
          </div>
        )}
        <div>
          <dt>No modelo</dt>
          <dd>{sides.length === 2 ? 'lados direito e esquerdo' : sides.join(', ')}</dd>
        </div>
      </dl>
      <Ficha concept={concept} />
      <div className={css.actions}>
        <button type="button" className={ui.button} aria-pressed={isolated} onClick={onIsolate}>
          <Focus size={18} aria-hidden="true" /> {isolated ? 'Mostrar o entorno' : 'Isolar'}
        </button>
        <button type="button" className={css.quiet} onClick={onHide}>
          <EyeOff size={18} aria-hidden="true" /> Ocultar
        </button>
      </div>
    </section>
  )
}

/** Ficha publicada: só o que passou por revisão aparece aqui, com a fonte de cada campo. */
function Ficha({ concept }: { concept: Concept }) {
  const ficha = useQuery(fichaQuery(concept.id))
  const me = useQuery(meQuery)
  const editor = me.data?.permissions.includes('conteudo:publicar')
  if (ficha.isPending) return <Skeleton lines={3} label="Carregando a ficha" />
  if (!ficha.data) {
    return (
      <p className={css.muted}>
        Ainda não há ficha revisada para esta estrutura.{' '}
        {editor && (
          <Link to="/admin/conteudo" search={{ estrutura: concept.id }}>
            Criar ou ver em Conteúdo
          </Link>
        )}
      </p>
    )
  }
  const { fields, references, number, publishedAt } = ficha.data
  return (
    <section className={css.ficha} aria-label="Ficha">
      <dl className={css.names}>
        {FICHA_FIELDS.filter(([key]) => fields[key]).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              {fields[key]}
              {references
                .filter((r) => r.field === key)
                .map((r) => (
                  <span key={`${r.sourceId}-${r.pageStart}`} className={css.cite}>
                    <Citation sourceId={r.sourceId} page={r.pageStart} />
                  </span>
                ))}
            </dd>
          </div>
        ))}
      </dl>
      <p className={css.muted}>
        Versão {number}, publicada em {new Date(publishedAt).toLocaleDateString('pt-BR')}.
        {editor && (
          <>
            {' '}
            <Link to="/admin/conteudo" search={{ estrutura: concept.id }}>
              Editar
            </Link>
          </>
        )}
      </p>
    </section>
  )
}
