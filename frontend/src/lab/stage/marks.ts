import type { Attachment, Concept, Landmark } from '../../api/client'
import type { SideId } from '../address'
import type { AttachmentKind } from '../attachments'

/** Um ponto com nome em cima do modelo: acidente do osso ou lugar em que o músculo se prende. */
export interface Mark {
  id: string
  text: string
  kind: 'acidente' | AttachmentKind | 'fixacao'
  at: [number, number, number]
  /** Direção de onde o ponto se vê, quando se sabe. */
  view?: [number, number, number]
  /** Para onde leva o toque: outra estrutura ou o próprio acidente. */
  conceptId: string
  landmark?: string
}

const KIND_WORDS = { origem: 'Origem', insercao: 'Inserção', fixacao: 'Fixação' } as const

// O corpo do modelo é simétrico, e os rótulos vêm só do lado direito: o esquerdo é o espelho.
const mirror = ([x, y, z]: [number, number, number], side?: SideId): [number, number, number] => [
  side === 'ESQUERDO' ? -x : x,
  y,
  z,
]

export function landmarkMarks(bone: Concept, side?: SideId): Mark[] {
  return bone.landmarks.flatMap(({ id, name, at, view }: Landmark) =>
    at
      ? [
          {
            id,
            text: name,
            kind: 'acidente' as const,
            at: mirror([at.x, at.y, at.z], side),
            view: view ? mirror([view.x, view.y, view.z], side) : undefined,
            conceptId: bone.id,
            landmark: id,
          },
        ]
      : [],
  )
}

/** Um ponto por osso, mesmo que o músculo tenha várias áreas pintadas nele. */
export function attachmentMarks(
  attachments: readonly Attachment[],
  kinds: ReadonlyMap<string, AttachmentKind>,
  nameOf: (id: string) => string,
  side?: SideId,
): Mark[] {
  const wanted = side ?? 'DIREITO'
  const marks = new Map<string, Mark>()
  for (const { id, boneId, side: own, at } of attachments) {
    if (own !== wanted && own !== 'MEDIANO') continue
    const kind = kinds.get(id) ?? 'fixacao'
    const key = `${boneId}|${kind}`
    if (marks.has(key)) continue
    marks.set(key, {
      id: key,
      text: `${KIND_WORDS[kind]}: ${nameOf(boneId)}`,
      kind,
      at: [at.x, at.y, at.z],
      conceptId: boneId,
    })
  }
  return [...marks.values()]
}

export interface Placed {
  x: number
  y: number
  left: boolean
  /** O nome cabe sem cobrir outro; sem isso, fica só o ponto. */
  named: boolean
}

/** Largura e altura de um nome, em pontos da tela. Medir cada um a cada quadro sairia caro. */
const widthOf = (text: string) => Math.min(170, text.length * 6.4 + 18)
const HEIGHT = 22
const GAP = 12

/** Nome à esquerda do ponto na metade esquerda do osso, à direita na outra. Quem chega depois e bate, perde o nome. */
export function layOut(
  points: readonly { x: number; y: number; text: string; first?: boolean }[],
  middle: number,
  screen: number,
): Placed[] {
  const taken: [number, number, number, number][] = []
  const order = points
    .map((_, i) => i)
    .sort((a, b) => Number(points[b]?.first ?? 0) - Number(points[a]?.first ?? 0))
  const placed: Placed[] = []
  for (const i of order) {
    const point = points[i] as (typeof points)[number]
    const width = widthOf(point.text)
    const boxFor = (left: boolean): [number, number, number, number] => {
      const start = left ? point.x - GAP - width : point.x + GAP
      return [start, point.y - HEIGHT / 2, start + width, point.y + HEIGHT / 2]
    }
    const free = (box: [number, number, number, number]) =>
      box[0] >= 0 &&
      box[2] <= screen &&
      taken.every((o) => box[2] < o[0] || box[0] > o[2] || box[3] < o[1] || box[1] > o[3])
    const natural = point.x < middle
    const left = free(boxFor(natural)) ? natural : !natural
    const box = boxFor(left)
    const named = Boolean(point.first) || free(box)
    if (named) taken.push(box)
    placed[i] = { x: point.x, y: point.y, left: named ? left : natural, named }
  }
  return placed
}
