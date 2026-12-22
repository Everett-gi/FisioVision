import type { DiagramBody, MapEdge, MapNode, NodeGroup } from '../api/client'
import { normalize } from '../lab/anatomy'

export const GROUP_LABELS: Record<NodeGroup, string> = {
  CONCEITO: 'Conceito',
  ESTRUTURA: 'Estrutura',
  NERVO: 'Nervo',
  FUNCAO: 'Função',
  AVALIACAO: 'Avaliação',
  TECNICA: 'Técnica',
  OUTRO: 'Outro',
}

export const GROUPS = Object.keys(GROUP_LABELS) as NodeGroup[]

export interface Tree {
  nodes: Map<string, MapNode>
  /** Filhos de cada nó na hierarquia, com a ligação que os une. */
  children: Map<string, { edge: MapEdge; node: MapNode }[]>
  parent: Map<string, string>
  /** Relações cruzadas que saem ou chegam em cada nó. */
  relations: Map<string, MapEdge[]>
}

export function tree(body: DiagramBody): Tree {
  const nodes = new Map(body.nodes.map((n) => [n.id, n]))
  const children = new Map<string, { edge: MapEdge; node: MapNode }[]>()
  const parent = new Map<string, string>()
  const relations = new Map<string, MapEdge[]>()
  for (const edge of body.edges) {
    const target = nodes.get(edge.to)
    if (!target || !nodes.has(edge.from)) continue
    if (edge.tree) {
      if (parent.has(edge.to)) continue
      parent.set(edge.to, edge.from)
      children.set(edge.from, [...(children.get(edge.from) ?? []), { edge, node: target }])
    } else {
      relations.set(edge.from, [...(relations.get(edge.from) ?? []), edge])
      relations.set(edge.to, [...(relations.get(edge.to) ?? []), edge])
    }
  }
  return { nodes, children, parent, relations }
}

/** Nós cujo nome contém a busca (sem acento nem caixa), e os ancestrais deles, para abrir os ramos. */
export function search(t: Tree, query: string): { matches: Set<string>; open: Set<string> } {
  const wanted = normalize(query)
  const matches = new Set<string>()
  const open = new Set<string>()
  if (!wanted) return { matches, open }
  for (const node of t.nodes.values()) {
    if (normalize(node.label).includes(wanted)) {
      matches.add(node.id)
      for (let p = t.parent.get(node.id); p; p = t.parent.get(p)) open.add(p)
    }
  }
  return { matches, open }
}

export interface Placed {
  node: MapNode
  x: number
  y: number
  children: number
}

export const NODE_WIDTH = 200
export const NODE_HEIGHT = 48
/** Vão entre as colunas: cabe o nome da ligação em duas linhas de 16 letras. */
const GAP = 130
const COLUMN = NODE_WIDTH + GAP
const ROW = 64
/** Altura de uma linha do nome da ligação. */
export const LINE = 13
/** Quanto a relação cruzada entre nós da mesma coluna sai para a direita das caixas. */
const BULGE = 60
/** Espaço à direita da última coluna para o nome dessas relações. */
const CROSS_ROOM = 210

/** Ligação pronta para desenhar: a linha e o nome dela, já quebrado e fora das caixas. */
export interface Drawn {
  edge: MapEdge
  path: string
  label: { x: number; y: number; anchor: 'middle' | 'start'; lines: string[] }
}

const middle = (p: Placed) => p.y + NODE_HEIGHT / 2

/** Da hierarquia: sai da direita do pai e chega na esquerda do filho. */
function owned(edge: MapEdge, from: Placed, to: Placed): Drawn {
  const a = { x: from.x + NODE_WIDTH, y: middle(from) }
  const b = { x: to.x, y: middle(to) }
  return {
    edge,
    path: `M${a.x},${a.y} C${a.x + 60},${a.y} ${b.x - 60},${b.y} ${b.x},${b.y}`,
    label: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, anchor: 'middle', lines: lines(edge.label, 16) },
  }
}

/**
 * Relação cruzada. Na mesma coluna, faz a curva pela direita das caixas. Em colunas diferentes, entra
 * pela esquerda da caixa mais à direita, um pouco abaixo da ligação da hierarquia.
 */
function crossing(edge: MapEdge, from: Placed, to: Placed, last: number): Drawn {
  if (from.x === to.x) {
    const x = from.x + NODE_WIDTH
    const [a, b] = [middle(from), middle(to)]
    return {
      edge,
      path: `M${x},${a} C${x + BULGE},${a} ${x + BULGE},${b} ${x},${b}`,
      label: {
        x: x + BULGE * 0.75 + 6,
        y: (a + b) / 2,
        anchor: 'start',
        lines: lines(edge.label, from.x === last ? 24 : 12, 3),
      },
    }
  }
  const [left, right] = from.x < to.x ? [from, to] : [to, from]
  const a = { x: left.x + NODE_WIDTH, y: middle(left) + 12 }
  const b = { x: right.x, y: middle(right) + 12 }
  return {
    edge,
    path: `M${a.x},${a.y} C${a.x + 60},${a.y} ${b.x - 60},${b.y} ${b.x},${b.y}`,
    label: { x: b.x - GAP / 2, y: b.y + 14, anchor: 'middle', lines: lines(edge.label, 16, 3) },
  }
}

/** Área que o nome ocupa, estimada pela letra de 11px. */
function area({ x, y, anchor, lines }: Drawn['label']) {
  const width = Math.max(...lines.map((l) => l.length)) * 6
  const left = anchor === 'middle' ? x - width / 2 : x
  const half = (lines.length * LINE) / 2
  return { left, right: left + width, top: y - half, bottom: y + half }
}

/** Sobe ou desce o nome da relação cruzada até não encostar em outro nome. */
function settle(link: Drawn, others: Drawn[]): Drawn {
  const taken = others.map((o) => area(o.label))
  for (let step = 0; step < 12; step++) {
    const y = link.label.y + Math.ceil(step / 2) * (step % 2 ? LINE : -LINE)
    const label = { ...link.label, y }
    const a = area(label)
    if (a.top < 0) continue
    if (!taken.some((b) => a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom))
      return { ...link, label }
  }
  return link
}

/**
 * Árvore da esquerda para a direita: cada folha numa linha, o pai no meio dos filhos. Ramo recolhido
 * some do desenho. As relações cruzadas só aparecem com as duas pontas à vista.
 */
export function layout(t: Tree, root: string | null | undefined, collapsed: Set<string>) {
  const placed = new Map<string, Placed>()
  let row = 0
  const visit = (id: string, depth: number): number => {
    const node = t.nodes.get(id)
    if (!node || placed.has(id)) return row * ROW
    const kids = collapsed.has(id) ? [] : (t.children.get(id) ?? [])
    let y: number
    if (kids.length === 0) {
      y = row * ROW
      row++
    } else {
      const ys = kids.map((k) => visit(k.node.id, depth + 1))
      y = ((ys[0] ?? 0) + (ys[ys.length - 1] ?? 0)) / 2
    }
    placed.set(id, { node, x: depth * COLUMN, y, children: t.children.get(id)?.length ?? 0 })
    return y
  }
  if (root) visit(root, 0)
  const all = [...placed.values()]
  const last = Math.max(...all.map((p) => p.x), 0)
  const links: Drawn[] = []
  for (const [id, kids] of t.children) {
    const from = placed.get(id)
    if (!from) continue
    for (const k of kids) {
      const to = placed.get(k.node.id)
      if (to) links.push(owned(k.edge, from, to))
    }
  }
  const crossed: Drawn[] = []
  for (const edge of new Set([...t.relations.values()].flat())) {
    const from = placed.get(edge.from)
    const to = placed.get(edge.to)
    if (from && to) crossed.push(settle(crossing(edge, from, to, last), [...links, ...crossed]))
  }
  const beside = crossed.some((c) => c.label.x > last + NODE_WIDTH)
  return {
    nodes: all,
    links,
    crossed,
    width: last + NODE_WIDTH + (beside ? CROSS_ROOM : 40),
    height: Math.max(row, 1) * ROW + 20,
  }
}

/** Quebra o nome para caber no desenho, em até duas linhas ou `max`; o nome inteiro fica na lista. */
export function lines(label: string, size = 24, max = 2): string[] {
  const words = label.split(/\s+/)
  const out: string[] = []
  let current = ''
  for (const word of words) {
    if ((current ? `${current} ${word}` : word).length <= size)
      current = current ? `${current} ${word}` : word
    else {
      if (current) out.push(current)
      current = word
    }
  }
  if (current) out.push(current)
  if (out.length <= max) return out.map((l) => (l.length > size ? `${l.slice(0, size - 1)}…` : l))
  const rest = out.slice(max - 1).join(' ')
  return [...out.slice(0, max - 1), `${rest.slice(0, size - 1)}…`]
}
