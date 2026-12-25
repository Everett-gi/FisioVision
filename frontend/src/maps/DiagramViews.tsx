import { ChevronDown, ChevronRight, Minus, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { DiagramBody, MapEdge, MapNode } from '../api/client'
import { Link } from '../nav'
import { formCss } from '../ui/forms'
import { Citation } from '../ui/parts'
import ui from '../ui/parts.module.css'
import { useSourcesShown } from '../ui/sources'
import css from './Maps.module.css'
import {
  GROUP_LABELS,
  GROUPS,
  LINE,
  layout,
  lines,
  NODE_HEIGHT,
  NODE_WIDTH,
  search,
  type Tree,
  tree,
} from './tree'
import { counting, UNITS, when } from './when'

type Ref = MapNode['refs'][number]

function Refs({ refs }: { refs: Ref[] }) {
  const shown = useSourcesShown()
  if (!shown || refs.length === 0) return null
  return (
    <span className={css.refs}>
      {refs.map((r) => (
        <Citation key={`${r.sourceId}-${r.pageStart}`} sourceId={r.sourceId} page={r.pageStart} />
      ))}
    </span>
  )
}

/**
 * Mapa com duas formas de ler: o desenho (para ver a forma) e a lista (para ler, buscar e navegar pelo
 * teclado). As duas usam o mesmo estado de ramos abertos e a mesma busca.
 */
export function MapView({ body }: { body: DiagramBody }) {
  const t = useMemo(() => tree(body), [body])
  const [mode, setMode] = useState<'mapa' | 'lista'>('mapa')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [query, setQuery] = useState('')
  const [zoom, setZoom] = useState(1)
  const found = useMemo(() => search(t, query), [t, query])
  const hidden = new Set([...collapsed].filter((id) => !found.open.has(id)))
  const toggle = (id: string) =>
    setCollapsed((old) => {
      const next = new Set(old)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const groups = GROUPS.filter((g) => body.nodes.some((n) => n.group === g))
  const root = body.root ?? body.nodes[0]?.id

  return (
    <div className={css.map}>
      <div className={css.toolbar}>
        <fieldset className={css.switch}>
          <legend className="sr-only">Forma de ver</legend>
          <button
            type="button"
            aria-pressed={mode === 'mapa'}
            className={ui.chip}
            onClick={() => setMode('mapa')}
          >
            Mapa
          </button>
          <button
            type="button"
            aria-pressed={mode === 'lista'}
            className={ui.chip}
            onClick={() => setMode('lista')}
          >
            Lista
          </button>
        </fieldset>
        <label className={css.search}>
          <span>Buscar conceito</span>
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
        </label>
        {query && (
          <p className={formCss.hint} aria-live="polite">
            {found.matches.size} {found.matches.size === 1 ? 'encontrado' : 'encontrados'}
          </p>
        )}
        <button type="button" className={formCss.secondary} onClick={() => setCollapsed(new Set())}>
          Abrir todos os ramos
        </button>
      </div>
      <ul className={css.legend} aria-label="Legenda das cores">
        {groups.map((g) => (
          <li key={g} data-group={g}>
            {GROUP_LABELS[g]}
          </li>
        ))}
        {body.edges.some((e) => !e.tree) && <li data-relation>Relação cruzada (tracejada)</li>}
      </ul>
      {mode === 'mapa' ? (
        <Drawing
          t={t}
          root={root}
          collapsed={hidden}
          matches={found.matches}
          zoom={zoom}
          setZoom={setZoom}
          onToggle={toggle}
        />
      ) : (
        <ListView t={t} root={root} collapsed={hidden} matches={found.matches} onToggle={toggle} />
      )}
    </div>
  )
}

function Drawing(props: {
  t: Tree
  root?: string | null
  collapsed: Set<string>
  matches: Set<string>
  zoom: number
  setZoom: (zoom: number) => void
  onToggle: (id: string) => void
}) {
  const { t, root, collapsed, matches, zoom, setZoom, onToggle } = props
  const placed = layout(t, root, collapsed)
  return (
    <div>
      <div className={css.zoom}>
        <button
          type="button"
          className={formCss.secondary}
          aria-label="Afastar"
          onClick={() => setZoom(Math.max(0.4, zoom - 0.2))}
        >
          <Minus size={18} aria-hidden="true" />
        </button>
        <button type="button" className={formCss.secondary} onClick={() => setZoom(1)}>
          Tamanho normal
        </button>
        <button
          type="button"
          className={formCss.secondary}
          aria-label="Aproximar"
          onClick={() => setZoom(Math.min(2, zoom + 0.2))}
        >
          <Plus size={18} aria-hidden="true" />
        </button>
        <span className={formCss.hint}>
          Toque num nó para recolher ou abrir o ramo.{' '}
          <span className="com-mouse">Para ler com o teclado, use a Lista.</span>
          <span className="com-dedo">Se o desenho ficar pequeno, use a Lista.</span>
        </span>
      </div>
      <section
        className={css.canvas}
        aria-label="Desenho do mapa (a lista tem o mesmo conteúdo)"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: área rolável precisa de foco pelo teclado (axe scrollable-region-focusable)
        tabIndex={0}
      >
        <svg
          width={placed.width * zoom}
          height={placed.height * zoom}
          viewBox={`-10 -10 ${placed.width} ${placed.height}`}
          aria-hidden="true"
          className={css.svg}
        >
          {placed.links.map((link) => (
            <path key={link.edge.id} d={link.path} className={css.link} />
          ))}
          {placed.crossed.map((link) => (
            <path key={link.edge.id} d={link.path} className={css.cross} />
          ))}
          {[...placed.links, ...placed.crossed].map(({ edge, label }) => (
            <text key={edge.id} className={css.linkLabel} textAnchor={label.anchor}>
              {label.lines.map((line, i, all) => (
                <tspan
                  // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas do nome
                  key={i}
                  x={label.x}
                  y={label.y + (i - (all.length - 1) / 2) * LINE + 4}
                >
                  {line}
                </tspan>
              ))}
            </text>
          ))}
          {placed.nodes.map((p) => (
            <g
              key={p.node.id}
              transform={`translate(${p.x},${p.y})`}
              className={css.node}
              data-group={p.node.group}
              data-match={matches.has(p.node.id) || undefined}
              data-node={p.node.id}
              // O desenho é complemento: pelo teclado, os mesmos botões estão na lista.
              onPointerUp={() => p.children > 0 && onToggle(p.node.id)}
            >
              <rect width={NODE_WIDTH} height={NODE_HEIGHT} rx={8} />
              {lines(p.node.label).map((line, i, all) => (
                <text
                  // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas do nome
                  key={i}
                  x={12}
                  y={NODE_HEIGHT / 2 + (i - (all.length - 1) / 2) * 15 + 5}
                >
                  {line}
                </text>
              ))}
              {p.children > 0 && (
                <text x={NODE_WIDTH - 16} y={NODE_HEIGHT / 2 + 5} className={css.more}>
                  {collapsed.has(p.node.id) ? `+${p.children}` : '−'}
                </text>
              )}
            </g>
          ))}
        </svg>
      </section>
    </div>
  )
}

function ListView(props: {
  t: Tree
  root?: string | null
  collapsed: Set<string>
  matches: Set<string>
  onToggle: (id: string) => void
}) {
  const { t, root, collapsed, matches, onToggle } = props
  const node = root ? t.nodes.get(root) : undefined
  if (!node) return <p className={formCss.hint}>Mapa vazio.</p>
  return (
    <ul className={css.list}>
      <Item t={t} node={node} collapsed={collapsed} matches={matches} onToggle={onToggle} seen={new Set()} />
    </ul>
  )
}

function Item(props: {
  t: Tree
  node: MapNode
  via?: MapEdge
  collapsed: Set<string>
  matches: Set<string>
  onToggle: (id: string) => void
  seen: Set<string>
}) {
  const { t, node, via, collapsed, matches, onToggle, seen } = props
  if (seen.has(node.id)) return null
  seen.add(node.id)
  const kids = t.children.get(node.id) ?? []
  const open = !collapsed.has(node.id)
  const relations = t.relations.get(node.id) ?? []
  const name = (id: string) => t.nodes.get(id)?.label ?? id
  return (
    <li data-group={node.group}>
      <div className={css.itemHead}>
        {kids.length > 0 ? (
          <button
            type="button"
            className={css.toggle}
            aria-expanded={open}
            aria-label={`${open ? 'Recolher' : 'Abrir'} ${node.label}`}
            onClick={() => onToggle(node.id)}
          >
            {open ? (
              <ChevronDown size={16} aria-hidden="true" />
            ) : (
              <ChevronRight size={16} aria-hidden="true" />
            )}
          </button>
        ) : (
          <span className={css.toggleSpace} />
        )}
        <span>
          {via && <span className={css.via}>{via.label} → </span>}
          {matches.has(node.id) ? <mark>{node.label}</mark> : <strong>{node.label}</strong>}{' '}
          <small className={css.tag}>{GROUP_LABELS[node.group]}</small>
          {node.conceptId && (
            <>
              {' '}
              <Link to="/laboratorio" search={{ estrutura: node.conceptId }}>
                ver em 3D
              </Link>
            </>
          )}
          {via && <Refs refs={via.refs} />}
        </span>
      </div>
      {node.note && (
        <p className={css.note}>
          {node.note} <Refs refs={node.refs} />
        </p>
      )}
      {relations.length > 0 && (
        <ul className={css.relations}>
          {relations.map((r) => (
            <li key={r.id}>
              Relação: {name(r.from)} <em>{r.label}</em> {name(r.to)} <Refs refs={r.refs} />
            </li>
          ))}
        </ul>
      )}
      {open && kids.length > 0 && (
        <ul>
          {kids.map((k) => (
            <Item
              key={k.node.id}
              t={t}
              node={k.node}
              via={k.edge}
              collapsed={collapsed}
              matches={matches}
              onToggle={onToggle}
              seen={seen}
            />
          ))}
        </ul>
      )}
    </li>
  )
}

/** Linha do tempo em lista ordenada: é o desenho e a alternativa em lista ao mesmo tempo. */
export function TimelineView({ body }: { body: DiagramBody }) {
  const groups = [...new Set(body.events.map((e) => e.group).filter(Boolean))] as string[]
  const [group, setGroup] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const shown = body.events.filter(
    (e) =>
      (!group || e.group === group) &&
      (!from || (e.end ?? e.start) >= Number(from)) &&
      (!to || e.start <= Number(to)),
  )
  const unit = UNITS[body.unit].one.toLowerCase()
  const count = counting(body)
  return (
    <div className={css.timeline}>
      {count && <p>{count}</p>}
      <div className={css.toolbar}>
        {groups.length > 0 && (
          <label className={formCss.field}>
            <span>Assunto</span>
            <select value={group} onChange={(e) => setGroup(e.target.value)}>
              <option value="">Todos</option>
              {groups.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </label>
        )}
        <label className={formCss.field}>
          <span>De ({unit})</span>
          <input type="number" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className={formCss.field}>
          <span>Até ({unit})</span>
          <input type="number" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </div>
      <p className={formCss.hint} aria-live="polite">
        {shown.length} de {body.events.length} {body.events.length === 1 ? 'evento' : 'eventos'}
      </p>
      <ol className={css.events}>
        {shown.map((e) => (
          <li key={e.id} data-milestone={e.milestone || undefined}>
            <span className={css.when}>{when(e, body.unit)}</span>
            <details>
              <summary>
                <strong>{e.title}</strong>
                {e.milestone && <small className={css.tag}>Marco</small>}
                {e.group && <small className={css.tag}>{e.group}</small>}
              </summary>
              {e.description && <p>{e.description}</p>}
              <Refs refs={e.refs} />
            </details>
          </li>
        ))}
      </ol>
    </div>
  )
}
