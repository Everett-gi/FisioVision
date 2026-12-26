import { useQuery } from '@tanstack/react-query'
import {
  ChevronsLeft,
  ChevronsRight,
  Ellipsis,
  Expand,
  Eye,
  Maximize,
  Minus,
  MousePointer2,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  X,
} from 'lucide-react'
import { Component, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate as useRouterNavigate } from 'react-router-dom'
import { type Catalog, type Concept, catalogQuery, fichasQuery } from '../api/client'
import { type LabSearch, readPlace, writePlace } from '../lab/address'
import { displayName } from '../lab/anatomy'
import { kindsFrom } from '../lab/attachments'
import { buildGlossary } from '../lab/links'
import { Controls } from '../lab/panels/Controls'
import { Detail } from '../lab/panels/Detail'
import { Index } from '../lab/panels/Index'
import panel from '../lab/panels/Panels.module.css'
import { Check } from '../lab/panels/parts'
import { SearchBox } from '../lab/panels/SearchBox'
import { crossedBy, planesOf } from '../lab/stage/Anatomy'
import { prefersLight } from '../lab/stage/light'
import { attachmentMarks, landmarkMarks, type Mark } from '../lab/stage/marks'
import Stage, { type StageHandle } from '../lab/stage/Stage'
import { hasWebGL, useModels } from '../lab/stage/useModels'
import { useLab, useLabPrefs } from '../lab/store'
import { areaName, SYSTEMS, systemOf } from '../lab/systems'
import { href, Link, useSearch } from '../nav'
import { Notice, Skeleton } from '../ui/parts'
import { useSourcesPref } from '../ui/sources'
import { useTheme } from '../ui/theme'
import { BodyFigure } from './BodyFigure'
import css from './LabPage.module.css'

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

/** O endereço e o palco dizem a mesma coisa: link abre no lugar certo, e o que se escolhe vai para o endereço. */
function useAddress() {
  const search = useSearch('/laboratorio')
  const { search: query } = useLocation()
  const navigate = useRouterNavigate()
  const written = useRef<string>(undefined)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    if (written.current !== query) useLab.getState().go(readPlace(search))
    written.current = query
    setReady(true)
  }, [query, search])

  useEffect(() => {
    let timer = 0
    const stop = useLab.subscribe((state) => {
      clearTimeout(timer)
      // O controle de opacidade muda dezenas de vezes por segundo; o endereço espera parar.
      timer = window.setTimeout(() => {
        const address = href({ to: '/laboratorio', search: writePlace(state) as LabSearch })
        const next = address.slice('/laboratorio'.length)
        if (next === written.current) return
        written.current = next
        void navigate(address, { replace: true, preventScrollReset: true })
      }, 200)
    })
    return () => {
      clearTimeout(timer)
      stop()
    }
  }, [navigate])
  return ready
}

function Lab({ catalog }: { catalog: Catalog }) {
  const ready = useAddress()
  const lab = useLab()
  const prefs = useLabPrefs()
  const theme = useTheme()
  const fichas = useQuery(fichasQuery)
  const stage = useRef<StageHandle>(null)
  const compass = useRef<HTMLDivElement>(null)
  const page = useRef<HTMLDivElement>(null)
  const [supported] = useState(hasWebGL)
  // Há navegador que diz ter WebGL e falha na hora de desenhar. Às vezes a segunda tentativa abre.
  const [broken, setBroken] = useState(false)
  /** Montar o corpo na placa de vídeo leva segundos no celular: até lá o palco está vazio, e o aviso continua. */
  const [drawn, setDrawn] = useState(false)
  const onDrawn = useCallback(() => setDrawn(true), [])
  const [searching, setSearching] = useState(false)
  const [moreCamera, setMoreCamera] = useState(false)
  /** Já apontou com o dedo: a explicação do modo seta não precisa mais aparecer. */
  const [aimed, setAimed] = useState(false)
  const onAim = useCallback(() => setAimed(true), [])
  const [sheet, setSheet] = useState<'ferramentas' | 'indice'>()

  const byId = useMemo(() => new Map(catalog.concepts.map((c) => [c.id, c])), [catalog])
  const owners = useMemo(
    () => new Map(catalog.concepts.flatMap((c) => c.structures.map((s) => [s.id, c] as const))),
    [catalog],
  )
  const kinds = useMemo(
    () => kindsFrom(fichas.data ?? [], catalog.attachments, byId, buildGlossary(catalog)),
    [fichas.data, catalog, byId],
  )
  const selected = lab.selected ? byId.get(lab.selected) : undefined

  // Só baixa o que está ligado, mais o sistema da escolhida: quem chega por um link vê a peça, mesmo com a camada apagada.
  const wanted = useMemo(() => {
    const extra: Record<string, boolean | undefined> = {
      'muscular-envoltorios': lab.extras.envoltorios,
      fixacoes: lab.extras.fixacoes,
      'respiratorio-segmentos': lab.extras.segmentos,
      'respiratorio-interno': lab.extras.pulmoes,
      'tegumentar-feminino': Boolean(lab.shown.tegumentar) && lab.body === 'feminino',
      tegumentar: Boolean(lab.shown.tegumentar) && lab.body === 'masculino',
      articular: Boolean(lab.shown.articular || lab.shown.esqueletico),
      cardiovascular: Boolean(lab.shown.cardiovascular || lab.extras.pulmoes),
    }
    const own = new Set(selected?.structures.map((s) => s.modelId))
    return catalog.models.filter(
      ({ id }) => own.has(id) || (id in extra ? extra[id] : Boolean(lab.shown[systemOf(id)])),
    )
  }, [catalog, lab.shown, lab.extras, lab.body, selected])

  const auto = useMemo(prefersLight, [])
  const light = prefs.quality === 'leve' || (prefs.quality === 'automatica' && auto)
  const { loaded, loading, failed, retry } = useModels(wanted, light, owners, supported && ready)
  const missing = wanted.some((model) => !model.available)
  const live = supported && !broken && loaded.length > 0
  useEffect(() => {
    if (!live) setDrawn(false)
  }, [live])

  const attached = useMemo(
    () => catalog.attachments.filter((a) => a.muscleId === selected?.id || a.boneId === selected?.id),
    [catalog, selected],
  )
  const marks = useMemo(() => {
    if (!selected) return []
    if (attached[0]?.muscleId === selected.id) {
      if (!lab.marks) return []
      return attachmentMarks(attached, kinds, (id) => displayName(byId.get(id) as Concept).text, lab.side)
    }
    return landmarkMarks(selected, lab.side).filter((mark) => lab.points.has(mark.id))
  }, [selected, attached, kinds, byId, lab.marks, lab.side, lab.points])
  const patches = useMemo(
    () => (attached.length ? new Set(attached.map((a) => a.id)) : undefined),
    [attached],
  )

  const crossed = useCrossed(loaded)

  const onMark = useCallback((mark: Mark) => {
    const { select, setLandmark, togglePoint, landmark } = useLab.getState()
    if (!mark.landmark) select(mark.conceptId)
    // O primeiro toque leva a câmera ao ponto; o segundo esconde.
    else if (mark.landmark === landmark) togglePoint(mark.landmark)
    else setLandmark(mark.landmark)
  }, [])

  useShortcuts(stage, () => setSearching(true))

  // Escolher algo no celular traz a ficha para a frente.
  useEffect(() => {
    if (lab.selected) setSheet(undefined)
  }, [lab.selected])

  const photo = async () => {
    const blob = await stage.current?.photo()
    if (!blob) return
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${selected ? displayName(selected).text : 'laboratorio'}.png`
    link.click()
    URL.revokeObjectURL(url)
  }
  const fullscreen = () =>
    void (document.fullscreenElement ? document.exitFullscreen() : page.current?.requestFullscreen())

  const problem = !supported
    ? 'Este navegador não abre 3D. O índice de estruturas tem as mesmas peças, com nome e fonte.'
    : missing
      ? 'O arquivo de um modelo 3D não está no servidor. O índice de estruturas continua funcionando.'
      : failed
        ? 'Um modelo 3D não baixou. O índice de estruturas continua funcionando.'
        : broken
          ? 'O 3D não abriu. O índice de estruturas continua funcionando.'
          : undefined
  const bothOpen = prefs.leftOpen || prefs.rightOpen

  return (
    <div
      ref={page}
      className={css.lab}
      data-left={prefs.leftOpen}
      data-right={prefs.rightOpen}
      data-sheet={sheet ?? 'nenhuma'}
      data-chosen={Boolean(selected)}
    >
      <h1 className="sr-only">Laboratório 3D</h1>

      <aside className={`${panel.panel} ${css.left}`} aria-label="Camadas e ferramentas">
        <button type="button" className={css.closeSheet} onClick={() => setSheet(undefined)}>
          <X size={18} aria-hidden="true" /> Fechar
        </button>
        <div className={css.tools}>
          <Controls
            light={light}
            crossed={crossed}
            nameOf={(concept) => displayName(concept).text}
            onView={(view) => stage.current?.lookFrom(view)}
            onPhoto={() => void photo()}
          />
        </div>
        <Index
          key={sheet === 'indice' ? 'aberto' : 'fechado'}
          concepts={catalog.concepts}
          open={sheet === 'indice' || !supported || broken}
        />
      </aside>

      <section className={css.stage} aria-label="Modelo 3D">
        {live ? (
          <StageBoundary onFail={() => setBroken(true)}>
            <Stage
              ref={stage}
              loaded={loaded}
              marks={marks}
              kinds={kinds}
              patches={patches}
              detailed={prefs.realistic && !light}
              fine={prefs.quality === 'alta'}
              dark={theme.dark}
              onMark={onMark}
              onDrawn={onDrawn}
              onAim={onAim}
              compass={compass}
            />
          </StageBoundary>
        ) : (
          <StaticStage />
        )}

        <div ref={compass} className={css.compass} aria-hidden="true" hidden={!live} data-over-stage>
          <div className={css.ring}>
            {['Sup', 'Inf', 'D', 'E', 'Ant', 'Post'].map((axis) => (
              <span key={axis} data-axis={axis}>
                {axis}
              </span>
            ))}
          </div>
          <p>
            <small>Vista</small> <strong data-view>Anterior</strong>
          </p>
        </div>

        <div className={css.corner} data-over-stage>
          {searching ? (
            <SearchBox concepts={catalog.concepts} onClose={() => setSearching(false)} />
          ) : (
            <IconButton label="Buscar estrutura" hint="/" onClick={() => setSearching(true)}>
              <Search size={19} aria-hidden="true" />
            </IconButton>
          )}
          <IconButton
            label={bothOpen ? 'Recolher os painéis' : 'Mostrar os painéis'}
            hint="M"
            wide
            onClick={() => {
              prefs.setPanel('leftOpen', !bothOpen)
              prefs.setPanel('rightOpen', !bothOpen)
            }}
          >
            {bothOpen ? (
              <PanelLeftClose size={19} aria-hidden="true" />
            ) : (
              <PanelLeftOpen size={19} aria-hidden="true" />
            )}
          </IconButton>
          <span className="com-dedo">
            <IconButton
              label="Usar o dedo como seta"
              pressed={prefs.pointer}
              onClick={() => {
                setAimed(false)
                prefs.togglePointer()
              }}
            >
              <MousePointer2 size={19} aria-hidden="true" />
            </IconButton>
          </span>
          <Showing dark={theme.dark} onDark={theme.toggle} />
          <IconButton label="Tela cheia" onClick={fullscreen}>
            <Maximize size={19} aria-hidden="true" />
          </IconButton>
        </div>

        {live && (
          <div
            className={css.camera}
            role="toolbar"
            aria-label="Câmera"
            data-more={moreCamera}
            data-over-stage
          >
            <IconButton label="Girar para a esquerda" hint="←" extra onClick={() => stage.current?.turn(-45)}>
              <RotateCcw size={18} aria-hidden="true" />
            </IconButton>
            <IconButton label="Girar para a direita" hint="→" extra onClick={() => stage.current?.turn(45)}>
              <RotateCw size={18} aria-hidden="true" />
            </IconButton>
            <IconButton label="Aproximar" hint="+" extra onClick={() => stage.current?.zoom(1)}>
              <Plus size={18} aria-hidden="true" />
            </IconButton>
            <IconButton label="Afastar" hint="−" extra onClick={() => stage.current?.zoom(-1)}>
              <Minus size={18} aria-hidden="true" />
            </IconButton>
            <IconButton label="Enquadrar" hint="F" onClick={() => stage.current?.frame()}>
              <Expand size={18} aria-hidden="true" />
            </IconButton>
            {/* No toque, o dedo já gira e aproxima: estes ficam guardados para quem prefere botão. */}
            <button
              type="button"
              className={`${css.icon} ${css.more}`}
              aria-expanded={moreCamera}
              aria-label="Botões de girar e aproximar"
              onClick={() => setMoreCamera(!moreCamera)}
            >
              {moreCamera ? <X size={18} aria-hidden="true" /> : <Ellipsis size={18} aria-hidden="true" />}
            </button>
          </div>
        )}

        {live && drawn && !loading.length && !problem && prefs.pointer && !aimed && (
          <div className={`${css.message} ${css.hint} com-dedo`} role="status" data-over-stage>
            Passe o dedo: a seta mostra o nome. Dois dedos giram.
          </div>
        )}
        {(loading.length > 0 || problem || (live && !drawn)) && (
          <div className={css.message} role="status" data-over-stage>
            {problem ?? (loading.length > 0 ? `Carregando: ${loading.join(', ')}…` : 'Abrindo o 3D…')}
            {(failed || broken) && supported && !missing && (
              <button type="button" onClick={failed ? retry : () => setBroken(false)}>
                Tentar de novo
              </button>
            )}
          </div>
        )}
        {lab.areas.length > 0 && (
          <p className={css.region} data-over-stage>
            <span>Região:</span> <strong>{lab.areas.map(areaName).join(', ')}</strong>
            <button type="button" onClick={() => lab.setAreas([])} title="Corpo inteiro">
              <X size={15} aria-hidden="true" /> <span>Corpo inteiro</span>
            </button>
          </p>
        )}
        <p className={css.credits} data-over-stage>
          <span>Lado direito do corpo à esquerda da tela.</span>{' '}
          <Link to="/acervo" hash="anatomed-modelos-3d">
            Créditos dos modelos
          </Link>
        </p>

        <PanelToggle
          side="left"
          open={prefs.leftOpen}
          onClick={() => prefs.setPanel('leftOpen', !prefs.leftOpen)}
        />
        <PanelToggle
          side="right"
          open={prefs.rightOpen}
          onClick={() => prefs.setPanel('rightOpen', !prefs.rightOpen)}
        />
      </section>

      <aside className={`${panel.panel} ${css.right}`} aria-label="Informações">
        {selected ? (
          <Detail key={selected.id} concept={selected} catalog={catalog} byId={byId} kinds={kinds} />
        ) : (
          <HowTo />
        )}
      </aside>

      <div className={css.dock}>
        <button
          type="button"
          aria-expanded={sheet === 'ferramentas'}
          onClick={() => setSheet(sheet === 'ferramentas' ? undefined : 'ferramentas')}
        >
          Camadas e ferramentas
        </button>
        <button
          type="button"
          aria-expanded={sheet === 'indice'}
          onClick={() => setSheet(sheet === 'indice' ? undefined : 'indice')}
        >
          Índice
        </button>
      </div>
    </div>
  )
}

/** Lista do corte. Olhar a malha de cada peça custa um pouco: espera o controle parar. */
function useCrossed(loaded: Parameters<typeof Stage>[0]['loaded']) {
  const state = useLab()
  const [crossed, setCrossed] = useState<{ name: string; color: string; concepts: Concept[] }[]>([])
  useEffect(() => {
    if (!state.cut.on) return setCrossed([])
    const timer = setTimeout(() => {
      const pieces = crossedBy(
        planesOf(state.cut),
        loaded.flatMap((m) => m.pieces),
        state,
      )
      const concepts = new Map(pieces.map((piece) => [piece.concept?.id, piece]))
      setCrossed(
        SYSTEMS.flatMap(({ id, name, color }) => {
          const own = [...concepts.values()]
            .filter((piece) => systemOf(piece.model) === id)
            .flatMap((piece) => piece.concept ?? [])
            .sort((a, b) =>
              displayName(a).text.localeCompare(displayName(b).text, 'pt-BR', { numeric: true }),
            )
          return own.length ? [{ name, color, concepts: own }] : []
        }),
      )
    }, 250)
    return () => clearTimeout(timer)
  }, [state, loaded])
  return crossed
}

function useShortcuts(stage: React.RefObject<StageHandle | null>, openSearch: () => void) {
  const open = useRef(openSearch)
  open.current = openSearch
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const field = target.closest('input, select, textarea, [contenteditable]')
      const type = field instanceof HTMLInputElement ? field.type : field && 'texto'
      // Caixa de marcar não usa letra, e o controle deslizante só usa as setas.
      if (type && type !== 'checkbox' && (type !== 'range' || event.key.startsWith('Arrow'))) return
      const lab = useLab.getState()
      const prefs = useLabPrefs.getState()
      const step = event.shiftKey ? 45 : 15
      const actions: Record<string, () => void> = {
        ArrowLeft: () => stage.current?.turn(-step),
        ArrowRight: () => stage.current?.turn(step),
        ArrowUp: () => stage.current?.turn(0, -step),
        ArrowDown: () => stage.current?.turn(0, step),
        '+': () => stage.current?.zoom(1),
        '=': () => stage.current?.zoom(1),
        '-': () => stage.current?.zoom(-1),
        '/': () => open.current(),
        Escape: () => lab.select(undefined),
        f: () => stage.current?.frame(),
        h: () => lab.selected && lab.hide(lab.selected),
        i: () => lab.selected && lab.toggle('isolated'),
        x: () => lab.toggle('xray'),
        '0': () => lab.showAll(),
        '[': () => prefs.setPanel('leftOpen', !prefs.leftOpen),
        ']': () => prefs.setPanel('rightOpen', !prefs.rightOpen),
        m: () => {
          const next = !(prefs.leftOpen || prefs.rightOpen)
          prefs.setPanel('leftOpen', next)
          prefs.setPanel('rightOpen', next)
        },
      }
      const action = actions[event.key] ?? actions[event.key.toLowerCase()]
      if (!action) return
      event.preventDefault()
      action()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [stage])
}

function IconButton(props: {
  label: string
  hint?: string
  wide?: boolean
  /** No toque, só aparece quando a pessoa pede mais botões. */
  extra?: boolean
  pressed?: boolean
  onClick: () => void
  children: ReactNode
}) {
  const { label, hint, wide, extra, pressed, onClick, children } = props
  return (
    <button
      type="button"
      className={css.icon}
      data-wide={wide}
      data-extra={extra}
      aria-pressed={pressed}
      aria-label={label}
      title={hint ? `${label} (${hint})` : label}
      onClick={onClick}
    >
      {children}
    </button>
  )
}

/** Um lugar só para escolher o que aparece na tela: nomes, pontos, fontes e tema. */
function Showing({ dark, onDark }: { dark: boolean; onDark: () => void }) {
  const lab = useLab()
  const sources = useSourcesPref()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const outside = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      // O mesmo Esc fecharia a ficha.
      event.stopPropagation()
      setOpen(false)
      box.current?.querySelector('button')?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onEscape)
    }
  }, [open])
  return (
    <div ref={box} className={css.showing}>
      <button
        type="button"
        className={css.icon}
        aria-expanded={open}
        aria-label="O que mostrar"
        title="O que mostrar"
        onClick={() => setOpen(!open)}
      >
        <Eye size={19} aria-hidden="true" />
      </button>
      {open && (
        <fieldset className={css.choices}>
          <legend>O que mostrar</legend>
          <Check checked={lab.names} onChange={() => lab.toggle('names')}>
            Nomes no 3D
          </Check>
          <Check checked={lab.marks} onChange={() => lab.toggle('marks')}>
            Origem e inserção no osso
          </Check>
          <Check checked={sources.shown} onChange={sources.toggle}>
            Fontes
          </Check>
          <Check checked={dark} onChange={onDark}>
            Tema escuro
          </Check>
        </fieldset>
      )}
    </div>
  )
}

function PanelToggle({
  side,
  open,
  onClick,
}: {
  side: 'left' | 'right'
  open: boolean
  onClick: () => void
}) {
  const what = side === 'left' ? 'o painel de camadas' : 'o painel de informações'
  const Icon = (side === 'left') === open ? ChevronsLeft : ChevronsRight
  return (
    <button
      type="button"
      className={css.toggle}
      data-side={side}
      aria-expanded={open}
      aria-label={`${open ? 'Recolher' : 'Mostrar'} ${what}`}
      title={`${open ? 'Recolher' : 'Mostrar'} ${what} (${side === 'left' ? '[' : ']'})`}
      onClick={onClick}
    >
      <Icon size={16} aria-hidden="true" />
    </button>
  )
}

function HowTo() {
  return (
    <section className={panel.howTo} aria-label="Como usar">
      <p>Como usar</p>
      <h2>Toque numa estrutura</h2>
      <p>
        A ficha aparece aqui.{' '}
        <span className="com-mouse">Passe o mouse sobre o modelo para ver os nomes.</span>
        <span className="com-dedo">
          Arraste para girar e use dois dedos para aproximar. Ligue a seta para ver os nomes passando o dedo.
        </span>{' '}
        A busca fica no alto.
      </p>
      <p>
        Use as <strong>camadas</strong> para trocar rápido o que aparece, ou escolha uma{' '}
        <strong>região</strong> para estudar uma parte do corpo.
      </p>
      <Link to="/estudar/leitura" className={panel.tool}>
        Ler os cartões
      </Link>
    </section>
  )
}

const StaticStage = () => (
  <div className={css.static}>
    <BodyFigure />
  </div>
)

/** Se a placa de vídeo cair no meio, some o 3D e fica a figura, com o aviso. O resto da página continua. */
class StageBoundary extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  override state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  override componentDidCatch() {
    this.props.onFail()
  }
  override render() {
    return this.state.failed ? null : this.props.children
  }
}
