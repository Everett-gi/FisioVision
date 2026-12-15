/** Campos da ficha anatômica, na ordem em que se estuda. */
export const FICHA_FIELDS = [
  ['origem', 'Origem'],
  ['insercao', 'Inserção'],
  ['acao', 'Ação'],
  ['inervacao', 'Inervação'],
  ['observacao', 'Observação'],
] as const

// Em revisão e aprovada vêm de antes da decisão de não ter revisor; para o dono, tudo isso é "a conferir".
export const STATE_LABELS = {
  RASCUNHO: 'A conferir',
  EM_REVISAO: 'A conferir',
  APROVADO: 'A conferir',
  PUBLICADO: 'Publicada',
  ARQUIVADO: 'Arquivada',
} as const
