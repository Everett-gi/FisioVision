import { describe, expect, it } from 'vitest'
import { lookOf, type PieceFacts } from './look'

const piece = (over: Partial<PieceFacts> = {}): PieceFacts => ({
  id: 'skeleton--femur-r',
  conceptId: 'skeleton--femur',
  name: 'Fêmur',
  side: 'DIREITO',
  model: 'esqueletico',
  tissue: 'osso',
  areas: ['membro-inferior'],
  ...over,
})
type State = Parameters<typeof lookOf>[1]
const state = (over: Partial<State> = {}): State => ({
  shown: { esqueletico: 1 },
  areas: [],
  selected: undefined,
  side: undefined,
  body: 'masculino',
  hidden: new Set(),
  isolated: false,
  xray: false,
  extras: {},
  ...over,
})
const plain = { opacity: 1, chosen: false, flowing: false }

describe('o que aparece no palco', () => {
  it('segue o sistema, a opacidade e a região', () => {
    expect(lookOf(piece(), state())).toEqual(plain)
    expect(lookOf(piece(), state({ shown: { esqueletico: 0.25 } }))?.opacity).toBe(0.25)
    expect(lookOf(piece(), state({ shown: { muscular: 1 } }))).toBeNull()
    expect(lookOf(piece(), state({ areas: ['cabeca'] }))).toBeNull()
  })

  it('a escolhida aparece sempre: com a camada apagada, escondida ou fora da região', () => {
    const chosen = { selected: 'skeleton--femur' }
    expect(lookOf(piece(), state({ ...chosen, shown: {}, areas: ['cabeca'], xray: true }))).toEqual({
      ...plain,
      chosen: true,
    })
    expect(lookOf(piece({ side: 'ESQUERDO' }), state({ ...chosen, side: 'DIREITO' }))?.chosen).toBe(false)
  })

  it('isolar some com o resto, e o raio X só apaga', () => {
    const other = piece({ conceptId: 'skeleton--tibia' })
    expect(lookOf(other, state({ selected: 'skeleton--femur', isolated: true }))).toBeNull()
    expect(lookOf(other, state({ selected: 'skeleton--femur', xray: true }))?.opacity).toBeLessThan(0.2)
    expect(lookOf(other, state({ hidden: new Set(['skeleton--tibia']) }))).toBeNull()
  })

  it('o disco da coluna acompanha o esqueleto; ligamento, não', () => {
    const joint = { model: 'articular', tissue: 'cartilagem' }
    expect(lookOf(piece({ ...joint, name: 'Disco intervertebral L4-L5' }), state())).toEqual(plain)
    expect(lookOf(piece({ ...joint, name: 'Ligamento cruzado anterior' }), state())).toBeNull()
  })

  it('cada corpo mostra a pele e as peças que são dele', () => {
    const shown = { tegumentar: 1, cardiovascular: 1 }
    const male = piece({ model: 'tegumentar', tissue: 'pele' })
    const female = piece({ model: 'tegumentar-feminino', tissue: 'pele' })
    const artery = piece({ model: 'cardiovascular', tissue: 'arteria', name: 'Artéria dorsal do pênis' })
    expect([male, female, artery].map((p) => Boolean(lookOf(p, state({ shown }))))).toEqual([
      true,
      false,
      true,
    ])
    expect([male, female, artery].map((p) => Boolean(lookOf(p, state({ shown, body: 'feminino' }))))).toEqual(
      [false, true, false],
    )
  })

  it('segmentos tomam o lugar dos lobos, e pulmão aberto deixa ver os vasos', () => {
    const shown = { respiratorio: 1 }
    const lobe = piece({ model: 'respiratorio', tissue: 'pulmao' })
    const segment = piece({ model: 'respiratorio-segmentos', tissue: 'segmento' })
    const vessel = piece({ model: 'cardiovascular', tissue: 'arteria-pulmonar' })
    expect(lookOf(segment, state({ shown }))).toBeNull()
    const segments = state({ shown, extras: { segmentos: true } })
    expect([lookOf(lobe, segments), lookOf(segment, segments)]).toEqual([null, plain])
    const inside = state({ shown, extras: { pulmoes: true } })
    expect(lookOf(lobe, inside)?.opacity).toBeLessThan(0.2)
    expect(lookOf(vessel, inside)?.opacity).toBe(1)
  })

  it('só vaso corre no fluxo de sangue, e só nervo nos impulsos', () => {
    const all = state({ shown: { cardiovascular: 1, nervoso: 1 }, extras: { sangue: true } })
    const artery = piece({ model: 'cardiovascular', tissue: 'arteria' })
    const nerve = piece({ model: 'nervoso', tissue: 'nervo' })
    expect([lookOf(artery, all)?.flowing, lookOf(nerve, all)?.flowing]).toEqual([true, false])
  })
})
