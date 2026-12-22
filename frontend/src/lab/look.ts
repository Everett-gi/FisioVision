import type { LabState } from './store'
import { type SystemId, systemOf } from './systems'

/** O que decide a aparência de uma peça, sem nada de three.js: dá para testar sem tela. */
export interface PieceFacts {
  id: string
  conceptId?: string
  name: string
  side: 'ESQUERDO' | 'DIREITO' | 'MEDIANO'
  model: string
  tissue: string
  areas: readonly string[]
}

export interface Look {
  opacity: number
  chosen: boolean
  flowing: boolean
}

type Facts = Pick<
  LabState,
  'shown' | 'areas' | 'selected' | 'side' | 'body' | 'hidden' | 'isolated' | 'xray' | 'extras'
>

const BLOOD = new Set(['arteria', 'veia', 'porta', 'arteria-pulmonar', 'veia-pulmonar'])
const NERVE = new Set(['nervo', 'trato-ascendente', 'trato-descendente'])
const LUNG_VESSEL = new Set(['arteria-pulmonar', 'veia-pulmonar'])
/** Membranas que, sólidas, esconderiam o que envolvem. */
const VEILS: Record<string, number> = { pleura: 0.15, capsula: 0.6, seio: 0.7 }
const VEILED = /^(omento maior|mesocólon)$/i
const MALE_ONLY = /pênis|testicular/i
const XRAY = 0.1

export const isChosen = (piece: PieceFacts, { selected, side }: Pick<LabState, 'selected' | 'side'>) =>
  selected !== undefined &&
  piece.conceptId === selected &&
  (!side || piece.side === side || piece.side === 'MEDIANO')

/** `null` quando a peça não aparece. */
export function lookOf(piece: PieceFacts, state: Facts): Look | null {
  const { shown, extras, body, isolated, xray, areas, hidden } = state
  // As áreas pintadas no osso são de músculo e osso ao mesmo tempo: quem decide é a opção delas.
  const patch = piece.model === 'fixacoes'
  if (!patch && isChosen(piece, state)) return { opacity: 1, chosen: true, flowing: false }
  if (isolated && state.selected) return null
  if (piece.conceptId && hidden.has(piece.conceptId)) return null
  if (areas.length && !piece.areas.some((area) => areas.includes(area as never))) return null
  if (patch)
    return extras.fixacoes && shown.esqueletico ? { opacity: 1, chosen: false, flowing: false } : null
  if (piece.model === 'tegumentar' && body === 'feminino') return null
  if (piece.model === 'tegumentar-feminino' && body === 'masculino') return null
  if (body === 'feminino' && MALE_ONLY.test(piece.name)) return null
  if (piece.model === 'muscular-envoltorios' && !extras.envoltorios) return null
  if (piece.model === 'respiratorio-segmentos' && !extras.segmentos) return null
  if (piece.model === 'respiratorio-interno' && !extras.pulmoes) return null
  if (extras.segmentos && piece.tissue === 'pulmao') return null

  const system = systemOf(piece.model) as SystemId
  let opacity = shown[system] ?? 0
  // Disco intervertebral é articulação, mas coluna sem disco parece desmontada.
  if (/^(disco intervertebral|núcleo pulposo)/i.test(piece.name))
    opacity = Math.max(opacity, shown.esqueletico ?? 0)
  if (extras.pulmoes && LUNG_VESSEL.has(piece.tissue)) opacity = Math.max(opacity, shown.respiratorio ?? 0)
  if (!opacity) return null

  if (extras.pulmoes && piece.tissue === 'pulmao') opacity *= 0.14
  if (VEILED.test(piece.name)) opacity *= 0.25
  opacity *= VEILS[piece.tissue] ?? 1
  const flowing =
    (Boolean(extras.sangue) && BLOOD.has(piece.tissue)) ||
    (Boolean(extras.impulsos) && NERVE.has(piece.tissue))
  if (xray) opacity = Math.min(opacity, XRAY)
  return { opacity, chosen: false, flowing }
}
