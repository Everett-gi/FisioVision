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
  /** Quanto o nome sobe ou desce em relação ao ponto. */
  shift: number
  /** O nome cabe sem cobrir outro; sem isso, fica só o ponto. */
  named: boolean
}

/** Largura e altura de um nome, em pontos da tela. Medir cada um a cada quadro sairia caro. */
const widthOf = (text: string) => Math.min(170, text.length * 6.4 + 18)
const HEIGHT = 22
const GAP = 12

/** Retângulo no palco: esquerda, alto, direita, baixo. */
export type Rect = [number, number, number, number]

const overlap = (a: Rect, b: Rect) =>
  Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0])) *
  Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]))

/**
 * Nome à esquerda do ponto na metade esquerda do osso, à direita na outra. Quem chega depois e bate, perde o nome.
 * `covered` são os lugares dos botões: nome embaixo deles não dá para ler nem tocar.
 */
export function layOut(
  points: readonly { x: number; y: number; text: string; first?: boolean }[],
  middle: number,
  screen: { width: number; height: number },
  covered: readonly Rect[] = [],
  overDots = false,
): Placed[] {
  const taken: Rect[] = []
  const order = points
    .map((_, i) => i)
    .sort((a, b) => Number(points[b]?.first ?? 0) - Number(points[a]?.first ?? 0))
  const placed: Placed[] = []
  for (const i of order) {
    const point = points[i] as (typeof points)[number]
    const width = widthOf(point.text)
    const boxFor = ({ left, shift }: { left: boolean; shift: number }): Rect => {
      const start = left ? point.x - GAP - width : point.x + GAP
      const top = point.y - HEIGHT / 2 + shift
      return [start, top, start + width, top + HEIGHT]
    }
    const whole: Rect = [0, 0, screen.width, screen.height]
    const others = overDots ? [] : points.filter((o) => o !== point)
    const dots = others.map((o): Rect => [o.x - 5, o.y - 5, o.x + 5, o.y + 5])
    /** Quanto do nome fica fora da tela, embaixo de um botão, ou em cima de outro nome ou ponto. */
    const lost = (box: Rect) =>
      width * HEIGHT -
      overlap(box, whole) +
      [...covered, ...taken, ...dots].reduce((sum, o) => sum + overlap(box, o), 0)
    const natural = point.x < middle
    // Do lado natural, do outro, e os dois de novo com o nome meia altura acima ou abaixo do ponto.
    const places = [0, -HEIGHT / 2, HEIGHT / 2].flatMap((shift) => [
      { left: natural, shift },
      { left: !natural, shift },
    ])
    const costs = places.map((place) => lost(boxFor(place)))
    const fits = costs.findIndex((cost) => cost < 1)
    const named = Boolean(point.first) || fits >= 0
    // O escolhido sempre tem nome: se não couber em lugar nenhum, vai para o que esconde menos.
    const best = places[fits >= 0 ? fits : costs.indexOf(Math.min(...costs))] as (typeof places)[number]
    if (named) taken.push(boxFor(best))
    placed[i] = {
      x: point.x,
      y: point.y,
      left: named ? best.left : natural,
      shift: named ? best.shift : 0,
      named,
    }
  }
  // Osso pequeno na tela: os pontos ficam colados, e nenhum nome cabe entre eles. Melhor um nome em cima de um ponto.
  if (!taken.length && points.length && !overDots) return layOut(points, middle, screen, covered, true)
  return placed
}
