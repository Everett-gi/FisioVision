import { describe, expect, it } from 'vitest'
import type { DiagramBody } from '../api/client'
import { layout, lines, NODE_WIDTH, search, tree } from './tree'

const body: DiagramBody = {
  root: 'r',
  nodes: [
    { id: 'r', label: 'Inervação', group: 'CONCEITO', refs: [] },
    { id: 'n', label: 'Nervo de teste', group: 'NERVO', refs: [] },
    { id: 'a', label: 'Músculo A', group: 'ESTRUTURA', refs: [] },
    { id: 'b', label: 'Músculo B', group: 'ESTRUTURA', refs: [] },
  ],
  edges: [
    { id: '1', from: 'r', to: 'n', label: 'nervo citado', tree: true, refs: [] },
    { id: '2', from: 'n', to: 'a', label: 'inerva', tree: true, refs: [] },
    { id: '3', from: 'n', to: 'b', label: 'inerva', tree: true, refs: [] },
    { id: '4', from: 'a', to: 'b', label: 'age com', tree: false, refs: [] },
  ],
  events: [],
  unit: 'ANO',
}

describe('mapa', () => {
  it('monta a hierarquia e separa as relações cruzadas', () => {
    const t = tree(body)
    expect(t.children.get('n')?.map((c) => c.node.id)).toEqual(['a', 'b'])
    expect(t.parent.get('a')).toBe('n')
    expect(t.relations.get('a')?.[0]?.label).toBe('age com')
  })

  it('põe o pai no meio dos filhos e some com o ramo recolhido', () => {
    const t = tree(body)
    const open = layout(t, 'r', new Set())
    const y = (id: string) => open.nodes.find((p) => p.node.id === id)?.y
    expect(y('n')).toBe(((y('a') ?? 0) + (y('b') ?? 0)) / 2)
    expect(open.crossed).toHaveLength(1)
    const closed = layout(t, 'r', new Set(['n']))
    expect(closed.nodes.map((p) => p.node.id).sort()).toEqual(['n', 'r'])
    expect(closed.crossed).toHaveLength(0)
  })

  it('põe o nome da ligação no vão entre as colunas, e o da relação cruzada à direita das caixas', () => {
    const open = layout(tree(body), 'r', new Set())
    const x = (id: string) => open.nodes.find((p) => p.node.id === id)?.x ?? 0
    const owns = open.links.find((l) => l.edge.id === '2')
    expect(owns?.label.x).toBe((x('n') + NODE_WIDTH + x('a')) / 2)
    const cross = open.crossed[0]
    expect(cross?.label.x).toBeGreaterThan(x('a') + NODE_WIDTH)
    expect(open.width).toBeGreaterThan((cross?.label.x ?? 0) + 100)
  })

  it('afasta os nomes de duas relações cruzadas entre os mesmos nós', () => {
    const twice = { ...body.edges[3], id: '5', from: 'b', to: 'a' } as DiagramBody['edges'][number]
    const open = layout(tree({ ...body, edges: [...body.edges, twice] }), 'r', new Set())
    const [first, second] = open.crossed.map((c) => c.label.y)
    expect(Math.abs((first ?? 0) - (second ?? 0))).toBeGreaterThanOrEqual(13)
  })

  it('busca sem acento e abre os ancestrais', () => {
    const found = search(tree(body), 'musculo b')
    expect([...found.matches]).toEqual(['b'])
    expect([...found.open].sort()).toEqual(['n', 'r'])
  })

  it('quebra nomes longos em duas linhas', () => {
    expect(lines('Nervo musculocutâneo e ramos de demonstração bem compridos', 20)).toHaveLength(2)
    expect(lines('Curto')).toEqual(['Curto'])
    expect(lines('move o braço no sentido contrário ao do', 16, 3)).toEqual([
      'move o braço no',
      'sentido',
      'contrário ao do',
    ])
  })
})
