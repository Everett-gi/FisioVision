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
const COLUMN = 260
const ROW = 64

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
  const links: { edge: MapEdge; from: Placed; to: Placed }[] = []
  for (const [id, kids] of t.children) {
    const from = placed.get(id)
    if (!from) continue
    for (const k of kids) {
      const to = placed.get(k.node.id)
      if (to) links.push({ edge: k.edge, from, to })
    }
  }
  const crossed = [...new Set([...t.relations.values()].flat())].flatMap((edge) => {
    const from = placed.get(edge.from)
    const to = placed.get(edge.to)
    return from && to ? [{ edge, from, to }] : []
  })
  const all = [...placed.values()]
  return {
    nodes: all,
    links,
    crossed,
    width: Math.max(...all.map((p) => p.x), 0) + NODE_WIDTH + 40,
    height: Math.max(row, 1) * ROW + 20,
  }
}

/** Quebra o nome em até duas linhas para caber no retângulo; o nome inteiro fica na lista. */
export function lines(label: string, size = 24): string[] {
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
  if (out.length <= 2) return out.map((l) => (l.length > size ? `${l.slice(0, size - 1)}…` : l))
  const second = out.slice(1).join(' ')
  return [out[0] ?? '', `${second.slice(0, size - 1)}…`]
}
