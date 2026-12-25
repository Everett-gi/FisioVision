import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Place, SideId } from './address'
import { AREA_SHOWN, type AreaId, type Body, PRESETS, type SystemId } from './systems'

export type CutAxis = 'sagital' | 'coronal' | 'transversal'
export interface Cut {
  on: boolean
  axis: CutAxis
  /** De -1 a 1, do começo ao fim do corpo naquele eixo. */
  position: number
  flipped: boolean
  filled: boolean
  slice: boolean
}
export type Quality = 'automatica' | 'leve' | 'detalhada' | 'alta'

/** Opções que mostram ou animam algo além dos sistemas. */
export const EXTRAS = ['envoltorios', 'fixacoes', 'sangue', 'impulsos', 'segmentos', 'pulmoes'] as const
export type Extra = (typeof EXTRAS)[number]

/** Sistema que precisa estar ligado para a opção aparecer. */
const EXTRA_NEEDS: Record<Extra, SystemId> = {
  envoltorios: 'muscular',
  fixacoes: 'esqueletico',
  sangue: 'cardiovascular',
  impulsos: 'nervoso',
  segmentos: 'respiratorio',
  pulmoes: 'respiratorio',
}

const NO_CUT: Cut = { on: false, axis: 'sagital', position: 0, flipped: false, filled: true, slice: false }

export interface LabState extends Place {
  hidden: ReadonlySet<string>
  isolated: boolean
  xray: boolean
  names: boolean
  /** Lugares em que o músculo escolhido se prende. */
  marks: boolean
  /** Acidentes do osso escolhido que a pessoa pediu para ver. O osso abre sem nenhum: há osso com cinquenta. */
  points: ReadonlySet<string>
  explode: number
  cut: Cut
  extras: Partial<Record<Extra, boolean>>

  go: (place: Place) => void
  select: (selected: string | undefined, side?: SideId, landmark?: string) => void
  setSide: (side: SideId | undefined) => void
  /** Leva a câmera a um acidente que já está à vista. */
  setLandmark: (landmark: string | undefined) => void
  togglePoint: (id: string) => void
  showPoints: (ids: Iterable<string>) => void
  setOpacity: (system: SystemId, opacity: number) => void
  toggleSystem: (system: SystemId) => void
  applyPreset: (id: string) => void
  setAreas: (areas: AreaId[]) => void
  setBody: (body: Body) => void
  toggle: (option: 'isolated' | 'xray' | 'names' | 'marks') => void
  toggleExtra: (extra: Extra) => void
  setExplode: (explode: number) => void
  changeCut: (change: Partial<Cut>) => void
  hide: (id: string) => void
  showAll: () => void
  reset: () => void
}

/** Troca o genital de um corpo pelo do outro quando algum deles está ligado. */
function dress(shown: LabState['shown'], body: Body): LabState['shown'] {
  const { 'genital-masculino': male, 'genital-feminino': female, ...rest } = shown
  const opacity = body === 'feminino' ? (female ?? male) : (male ?? female)
  return opacity ? { ...rest, [`genital-${body}`]: opacity } : rest
}

const START = {
  areas: [] as AreaId[],
  shown: { esqueletico: 1 } as LabState['shown'],
  selected: undefined,
  side: undefined,
  landmark: undefined,
  body: 'masculino' as Body,
  hidden: new Set<string>() as ReadonlySet<string>,
  isolated: false,
  xray: false,
  names: true,
  marks: true,
  points: only(undefined),
  explode: 0,
  cut: NO_CUT,
  extras: {},
}

export const useLab = create<LabState>()((set) => ({
  ...START,

  go: (place) =>
    set((old) => {
      const same = place.selected === old.selected
      return {
        ...place,
        isolated: old.isolated && same,
        points: same && place.landmark && old.points.has(place.landmark) ? old.points : only(place.landmark),
      }
    }),
  select: (selected, side, landmark) =>
    set((old) => ({
      selected,
      side,
      landmark,
      points: only(landmark),
      isolated: old.isolated && selected !== undefined,
      // Escolher pela busca algo que foi escondido traz de volta.
      hidden: selected && old.hidden.has(selected) ? without(old.hidden, selected) : old.hidden,
    })),
  setSide: (side) => set({ side }),
  setLandmark: (landmark) => set({ landmark }),
  togglePoint: (id) =>
    set((old) =>
      old.points.has(id)
        ? { points: without(old.points, id), landmark: old.landmark === id ? undefined : old.landmark }
        : { points: new Set(old.points).add(id), landmark: id },
    ),
  showPoints: (ids) => set({ points: new Set(ids), landmark: undefined }),
  setOpacity: (system, opacity) =>
    set((old) => {
      const { [system]: _, ...rest } = old.shown
      return { shown: opacity > 0 ? { ...rest, [system]: opacity } : rest }
    }),
  toggleSystem: (system) =>
    set((old) => {
      const { [system]: opacity, ...rest } = old.shown
      if (opacity) return { shown: rest }
      const body = system.startsWith('genital-') ? (system.slice('genital-'.length) as Body) : old.body
      return { shown: dress({ ...rest, [system]: 1 }, body), body }
    }),
  applyPreset: (id) =>
    set((old) => ({ shown: PRESETS.find((preset) => preset.id === id)?.shown(old.body) ?? old.shown })),
  setAreas: (areas) =>
    set((old) => ({
      areas,
      shown: areas.length ? { ...AREA_SHOWN, ...old.shown } : old.shown,
      selected: undefined,
      side: undefined,
      landmark: undefined,
      points: only(undefined),
      isolated: false,
    })),
  setBody: (body) => set((old) => ({ body, shown: dress(old.shown, body) })),
  toggle: (option) => set((old) => ({ [option]: !old[option] })),
  toggleExtra: (extra) =>
    set((old) => {
      const on = !old.extras[extra]
      const extras = { ...old.extras, [extra]: on }
      // Segmentos e pulmão aberto mostram o mesmo lugar de dois jeitos: um de cada vez.
      if (on && extra === 'segmentos') extras.pulmoes = false
      if (on && extra === 'pulmoes') extras.segmentos = false
      const system = EXTRA_NEEDS[extra]
      return { extras, shown: on && !old.shown[system] ? { ...old.shown, [system]: 1 } : old.shown }
    }),
  setExplode: (explode) => set({ explode }),
  changeCut: (change) => set((old) => ({ cut: { ...old.cut, on: true, ...change } })),
  hide: (id) =>
    set((old) => ({
      hidden: new Set(old.hidden).add(id),
      ...(old.selected === id
        ? {
            selected: undefined,
            side: undefined,
            landmark: undefined,
            points: only(undefined),
            isolated: false,
          }
        : {}),
    })),
  showAll: () => set({ hidden: new Set(), isolated: false }),
  reset: () => set(START),
}))

function only(id: string | undefined): ReadonlySet<string> {
  return new Set(id ? [id] : [])
}

function without(all: ReadonlySet<string>, id: string): ReadonlySet<string> {
  const left = new Set(all)
  left.delete(id)
  return left
}

/** Partes da ficha que abrem e fecham. As fontes têm a própria preferência, que vale para o app todo. */
export type FoldId = 'ficha' | 'fixacoes' | 'acidentes'

export interface LabPrefs {
  quality: Quality
  /** Relevo, brilho e sombra de contato. */
  realistic: boolean
  leftOpen: boolean
  rightOpen: boolean
  favorites: string[]
  /** O dedo vira seta: passa por cima e mostra o nome, sem girar o corpo. Só vale para toque. */
  pointer: boolean
  /** O que fica aberto na ficha, igual para toda estrutura. */
  folds: Partial<Record<FoldId, boolean>>
  setQuality: (quality: Quality) => void
  toggleRealistic: () => void
  setPanel: (panel: 'leftOpen' | 'rightOpen', open: boolean) => void
  toggleFavorite: (id: string) => void
  togglePointer: () => void
  setFold: (fold: FoldId, open: boolean) => void
}

/** Gosto de cada um, guardado neste aparelho. */
export const useLabPrefs = create<LabPrefs>()(
  persist(
    (set) => ({
      quality: 'automatica',
      realistic: true,
      leftOpen: true,
      rightOpen: true,
      favorites: [],
      pointer: false,
      folds: { ficha: true },
      setQuality: (quality) => set({ quality }),
      toggleRealistic: () => set((old) => ({ realistic: !old.realistic })),
      setPanel: (panel, open) => set({ [panel]: open }),
      toggleFavorite: (id) =>
        set((old) => ({
          favorites: old.favorites.includes(id)
            ? old.favorites.filter((other) => other !== id)
            : [...old.favorites, id],
        })),
      togglePointer: () => set((old) => ({ pointer: !old.pointer })),
      setFold: (fold, open) => set((old) => ({ folds: { ...old.folds, [fold]: open } })),
    }),
    { name: 'laboratorio' },
  ),
)
