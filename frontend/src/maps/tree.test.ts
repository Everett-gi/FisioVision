import { describe, expect, it } from 'vitest'
import type { DiagramBody } from '../api/client'
import { layout, lines, search, tree } from './tree'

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

  it('busca sem acento e abre os ancestrais', () => {
    const found = search(tree(body), 'musculo b')
    expect([...found.matches]).toEqual(['b'])
    expect([...found.open].sort()).toEqual(['n', 'r'])
  })

  it('quebra nomes longos em duas linhas', () => {
    expect(lines('Nervo musculocutâneo e ramos de demonstração bem compridos', 20)).toHaveLength(2)
    expect(lines('Curto')).toEqual(['Curto'])
  })
})
