/** Sistemas do corpo, na ordem do painel. A cor é a do quadradinho e a base da cor das peças. */
export const SYSTEMS = [
  { id: 'esqueletico', name: 'Esquelético', color: '#e6dcc3' },
  { id: 'articular', name: 'Articular', color: '#7ea9bf' },
  { id: 'muscular', name: 'Muscular', color: '#a7352d' },
  { id: 'nervoso', name: 'Nervoso', color: '#e2bd62' },
  { id: 'cardiovascular', name: 'Cardiovascular', color: '#c2372b' },
  { id: 'respiratorio', name: 'Respiratório', color: '#dc9f9b' },
  { id: 'digestorio', name: 'Digestório', color: '#c98a5c' },
  { id: 'urinario', name: 'Urinário', color: '#cda93c' },
  { id: 'genital-masculino', name: 'Genital masculino', color: '#a9739f' },
  { id: 'genital-feminino', name: 'Genital feminino', color: '#c8638b' },
  { id: 'endocrino', name: 'Endócrino e linfático', color: '#5b9c70' },
  { id: 'tegumentar', name: 'Tegumentar', color: '#e4bb9d' },
] as const
export type SystemId = (typeof SYSTEMS)[number]['id']
export const SYSTEM_IDS = SYSTEMS.map((system) => system.id) as SystemId[]
export const systemName = (id: SystemId) => SYSTEMS.find((system) => system.id === id)?.name ?? id
export const systemColor = (id: SystemId) => SYSTEMS.find((system) => system.id === id)?.color ?? '#999'

export type Body = 'masculino' | 'feminino'

/** Arquivos que não são um sistema inteiro: aparecem só quando a opção deles está ligada. */
const EXTRA_MODELS: Record<string, SystemId> = {
  'tegumentar-feminino': 'tegumentar',
  'muscular-envoltorios': 'muscular',
  'respiratorio-segmentos': 'respiratorio',
  'respiratorio-interno': 'respiratorio',
  fixacoes: 'muscular',
}
export const systemOf = (modelId: string): SystemId => EXTRA_MODELS[modelId] ?? (modelId as SystemId)

export type Shown = Partial<Record<SystemId, number>>

/** Um toque troca tudo o que aparece. O osso fica de leve atrás, para a pessoa se localizar. */
export const PRESETS: { id: string; name: string; shown: (body: Body) => Shown }[] = [
  { id: 'esqueleto', name: 'Esqueleto', shown: () => ({ esqueletico: 1 }) },
  { id: 'articulacoes', name: 'Articulações', shown: () => ({ esqueletico: 1, articular: 1 }) },
  { id: 'musculos', name: 'Músculos', shown: () => ({ esqueletico: 1, muscular: 1 }) },
  {
    id: 'orgaos',
    name: 'Órgãos',
    shown: (body) => ({
      esqueletico: 0.25,
      cardiovascular: 1,
      respiratorio: 1,
      digestorio: 1,
      urinario: 1,
      endocrino: 1,
      [`genital-${body}`]: 1,
    }),
  },
  { id: 'neuro', name: 'Neuro', shown: () => ({ esqueletico: 0.25, nervoso: 1 }) },
  { id: 'vasos', name: 'Vasos', shown: () => ({ esqueletico: 0.25, cardiovascular: 1 }) },
  { id: 'pele', name: 'Pele', shown: () => ({ tegumentar: 1 }) },
]

export const AREAS = [
  { id: 'cabeca', name: 'Cabeça' },
  { id: 'pescoco', name: 'Pescoço' },
  { id: 'torax', name: 'Tórax' },
  { id: 'dorso', name: 'Dorso e coluna' },
  { id: 'abdome', name: 'Abdome' },
  { id: 'pelve', name: 'Pelve e períneo' },
  { id: 'membro-superior', name: 'Membro superior' },
  { id: 'membro-inferior', name: 'Membro inferior' },
] as const
export type AreaId = (typeof AREAS)[number]['id']
export const areaName = (id: string) => AREAS.find((area) => area.id === id)?.name ?? id

/** As quatro regiões do resto do app, em termos das áreas daqui. */
export const REGION_AREAS: Record<string, AreaId[]> = {
  'cabeca-e-pescoco': ['cabeca', 'pescoco'],
  tronco: ['torax', 'dorso', 'abdome', 'pelve'],
  'membros-superiores': ['membro-superior'],
  'membros-inferiores': ['membro-inferior'],
}
/** Quem escolhe estudar uma área quer ver o que passa por ela, e não só o osso. */
export const AREA_SHOWN: Shown = {
  esqueletico: 1,
  articular: 1,
  muscular: 1,
  nervoso: 1,
  cardiovascular: 1,
}

export type ViewId = 'anterior' | 'posterior' | 'direita' | 'esquerda' | 'superior' | 'inferior'
/** Azimute e inclinação da câmera, em graus. O lado direito do corpo fica à esquerda da tela. */
export const VIEWS: { id: ViewId; name: string; azimuth: number; polar: number }[] = [
  { id: 'anterior', name: 'Anterior', azimuth: 0, polar: 90 },
  { id: 'posterior', name: 'Posterior', azimuth: 180, polar: 90 },
  { id: 'direita', name: 'Lat. direita', azimuth: -90, polar: 90 },
  { id: 'esquerda', name: 'Lat. esquerda', azimuth: 90, polar: 90 },
  { id: 'superior', name: 'Superior', azimuth: 0, polar: 1 },
  { id: 'inferior', name: 'Inferior', azimuth: 0, polar: 179 },
]
