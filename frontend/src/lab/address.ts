import {
  AREA_SHOWN,
  AREAS,
  type AreaId,
  type Body,
  REGION_AREAS,
  type Shown,
  SYSTEM_IDS,
  type SystemId,
} from './systems'

/** O que o endereço do laboratório guarda: dá para mandar o link do que se está vendo. */
export interface LabSearch {
  regiao?: string
  camadas?: string
  estrutura?: string
  lado?: string
  acidente?: string
  corpo?: string
}

const NAMES = ['regiao', 'camadas', 'estrutura', 'lado', 'acidente', 'corpo'] as const

export const readLabSearch = (query: URLSearchParams): LabSearch =>
  Object.fromEntries(NAMES.flatMap((name) => (query.get(name) ? [[name, query.get(name)]] : [])))

export type SideId = 'DIREITO' | 'ESQUERDO'
const SIDES: Record<string, SideId> = { direito: 'DIREITO', esquerdo: 'ESQUERDO' }

/** O pedaço do estado do laboratório que cabe no endereço. */
export interface Place {
  areas: AreaId[]
  shown: Shown
  selected?: string
  side?: SideId
  landmark?: string
  body: Body
}

// Endereços de antes, quando só havia três camadas: links já mandados continuam abrindo.
const OLD_LAYERS: Record<string, SystemId> = {
  skeleton: 'esqueletico',
  muscles: 'muscular',
  joints: 'articular',
}

/** "esqueletico.25,nervoso": o número é a opacidade em por cento, quando não é cheia. */
export function readShown(value: string | undefined): Shown | undefined {
  const entries = (value ?? '').split(',').flatMap((item) => {
    const [name = '', percent] = item.split('.')
    const id = OLD_LAYERS[name] ?? (name as SystemId)
    if (!SYSTEM_IDS.includes(id)) return []
    const opacity = percent === undefined ? 1 : Number(percent) / 100
    return [[id, opacity > 0 && opacity <= 1 ? opacity : 1]]
  })
  return entries.length ? Object.fromEntries(entries) : undefined
}

export const writeShown = (shown: Shown) =>
  SYSTEM_IDS.filter((id) => shown[id])
    .map((id) => (shown[id] === 1 ? id : `${id}.${Math.round((shown[id] ?? 0) * 100)}`))
    .join(',')

const readAreas = (value: string | undefined): AreaId[] => {
  const region = value && REGION_AREAS[value]
  if (region) return region
  return AREAS.some((area) => area.id === value) ? [value as AreaId] : []
}

const writeAreas = (areas: AreaId[]) =>
  Object.keys(REGION_AREAS).find((id) => REGION_AREAS[id]?.join() === areas.join() && areas.length > 1) ??
  areas[0]

export function readPlace(search: LabSearch): Place {
  const areas = readAreas(search.regiao)
  return {
    areas,
    shown: readShown(search.camadas) ?? (areas.length ? AREA_SHOWN : { esqueletico: 1 }),
    selected: search.estrutura,
    side: SIDES[search.lado ?? ''],
    landmark: search.acidente,
    body: search.corpo === 'feminino' ? 'feminino' : 'masculino',
  }
}

export function writePlace(place: Place): LabSearch {
  const plain = writeShown(place.areas.length ? AREA_SHOWN : { esqueletico: 1 })
  const shown = writeShown(place.shown)
  return {
    regiao: writeAreas(place.areas),
    camadas: shown === plain ? undefined : shown,
    estrutura: place.selected,
    lado: place.side?.toLowerCase(),
    acidente: place.landmark,
    corpo: place.body === 'feminino' ? 'feminino' : undefined,
  }
}
