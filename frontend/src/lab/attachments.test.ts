import { describe, expect, it } from 'vitest'
import type { Attachment, Concept, PublishedFicha } from '../api/client'
import { groupAttachments, kindsFrom } from './attachments'
import { buildGlossary } from './links'
import { attachmentMarks, landmarkMarks, layOut, type Rect } from './stage/marks'

const point = (x: number, y: number, z = 0) => ({ x, y, z })
const bone = (
  id: string,
  name: string,
  marks: [string, { x: number; y: number; z: number }][] = [],
): Concept => ({
  id: `skeleton--${id}`,
  englishName: id,
  latinName: null,
  portugueseName: { name, sourceId: 'ta2', page: 1, state: 'EM_REVISAO' },
  otherNames: [],
  regionId: null,
  areas: [],
  modelSourceId: null,
  structures: [{ id: `skeleton--${id}-r`, modelId: 'esqueletico', side: 'DIREITO' }],
  landmarks: marks.map(([text, at]) => ({
    id: `${id}--${text}`,
    name: text,
    sourceId: 'ta2',
    page: 1,
    at,
    view: at,
  })),
})
const clavicle = bone('clavicle', 'Clavícula')
const humerus = bone('humerus', 'Úmero', [
  ['Fossa radial', point(-0.2, 1.1)],
  ['Tubérculo maior', point(-0.2, 1.4)],
])
const concepts = [clavicle, humerus]
const byId = new Map(concepts.map((c) => [c.id, c]))
const attachment = (id: string, boneId: string, at = point(-0.2, 1.3)): Attachment => ({
  id,
  muscleId: 'muscles--m',
  boneId: `skeleton--${boneId}`,
  side: at.x < 0 ? 'DIREITO' : 'ESQUERDO',
  at,
})
const ficha = (origem: string, insercao: string): PublishedFicha => ({
  conceptId: 'muscles--m',
  number: 1,
  publishedAt: '2026-12-22T00:00:00Z',
  fields: { origem, insercao },
  references: [],
})
const kinds = (f: PublishedFicha, all: Attachment[]) => [
  ...kindsFrom([f], all, byId, buildGlossary({ concepts })),
]

describe('origem e inserção', () => {
  it('vêm do osso que a ficha cita em cada campo', () => {
    const all = [attachment('a', 'clavicle'), attachment('b', 'humerus')]
    expect(kinds(ficha('Terço lateral da clavícula.', 'Corpo do úmero.'), all)).toEqual([
      ['a', 'origem'],
      ['b', 'insercao'],
    ])
  })

  it('no mesmo osso, decide o acidente mais perto, dos dois lados do corpo', () => {
    const all = [
      attachment('baixo', 'humerus', point(-0.2, 1.12)),
      attachment('alto', 'humerus', point(0.2, 1.38)),
    ]
    expect(kinds(ficha('Fossa radial', 'Tubérculo maior'), all)).toEqual([
      ['baixo', 'origem'],
      ['alto', 'insercao'],
    ])
  })

  it('sem ficha que diga, não se inventa', () => {
    const all = [attachment('a', 'clavicle')]
    expect(kinds(ficha('Escápula.', 'Úmero.'), all)).toEqual([])
    expect(groupAttachments(all, new Map(), 'boneId')).toEqual({
      origem: [],
      insercao: [],
      fixacao: ['skeleton--clavicle'],
    })
  })
})

describe('pontos no palco', () => {
  it('o lado esquerdo é o espelho do direito', () => {
    expect(landmarkMarks(humerus, 'ESQUERDO')[0]?.at).toEqual([0.2, 1.1, 0])
    expect(landmarkMarks(humerus)[0]?.at).toEqual([-0.2, 1.1, 0])
  })

  it('um ponto por osso, com origem ou inserção no nome', () => {
    const all = [attachment('a', 'clavicle'), attachment('b', 'clavicle'), attachment('c', 'humerus')]
    const marks = attachmentMarks(
      all,
      new Map([
        ['a', 'origem'],
        ['b', 'origem'],
      ]),
      (id) => byId.get(id)?.portugueseName?.name ?? '',
    )
    expect(marks.map((m) => m.text)).toEqual(['Origem: Clavícula', 'Fixação: Úmero'])
  })

  it('nome que cobriria outro some; o escolhido fica, e nenhum sai da tela', () => {
    const at = (x: number, y: number, first = false) => ({ x, y, text: 'Trocanter maior', first })
    const stage = { width: 600, height: 400 }
    const placed = layOut([at(300, 100), at(302, 104), at(301, 102, true), at(590, 300)], 200, stage)
    expect(placed[2]?.named).toBe(true)
    expect(placed.slice(0, 3).filter((p) => p.named).length).toBeLessThan(3)
    expect(placed[3]).toMatchObject({ named: true, left: true })
  })

  it('nome não fica embaixo de botão: vai para o outro lado, ou fica só o ponto', () => {
    const stage = { width: 412, height: 300 }
    const point = (x: number, y: number, first = false) => ({ x, y, text: 'Cabeça do fêmur', first })
    const search: Rect = [250, 12, 400, 56]
    expect(layOut([point(214, 38)], 200, stage)[0]).toMatchObject({ named: true, left: false })
    expect(layOut([point(214, 38)], 200, stage, [search])[0]).toMatchObject({ named: true, left: true })
    const both: Rect[] = [search, [0, 12, 200, 56]]
    expect(layOut([point(214, 38)], 200, stage, both)[0]).toMatchObject({ named: false })
    // Pontos colados: algum nome aparece, mesmo em cima de outro ponto.
    const crowd = [0, 1, 2, 3, 4, 5].flatMap((i) => [point(150 + i * 20, 150), point(150 + i * 20, 168)])
    expect(layOut(crowd, 200, { width: 412, height: 300 }).some((p) => p.named)).toBe(true)
    // O escolhido não perde o nome: fica do lado em que se lê mais dele.
    expect(layOut([point(214, 38, true)], 200, stage, both)[0]).toMatchObject({ named: true })
  })
})
