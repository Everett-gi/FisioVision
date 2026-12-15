/** Campos da ficha anatômica, na ordem em que se estuda. */
export const FICHA_FIELDS = [
  ['origem', 'Origem'],
  ['insercao', 'Inserção'],
  ['acao', 'Ação'],
  ['inervacao', 'Inervação'],
  ['observacao', 'Observação'],
] as const

export const STATE_LABELS = {
  RASCUNHO: 'Rascunho',
  EM_REVISAO: 'Em revisão',
  APROVADO: 'Aprovada',
  PUBLICADO: 'Publicada',
  ARQUIVADO: 'Arquivada',
} as const
