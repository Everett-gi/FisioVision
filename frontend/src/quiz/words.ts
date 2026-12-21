import type { AttemptMode, Difficulty, QuestionType } from '../api/client'

export const TYPES: QuestionType[] = [
  'ESCOLHA_UNICA',
  'ESCOLHA_MULTIPLA',
  'VERDADEIRO_FALSO',
  'ORDENACAO',
  'ASSOCIACAO',
  'RESPOSTA_CURTA',
]

export const TYPE_LABELS: Record<QuestionType, string> = {
  ESCOLHA_UNICA: 'Escolha única',
  ESCOLHA_MULTIPLA: 'Múltipla seleção',
  VERDADEIRO_FALSO: 'Verdadeiro ou falso',
  ORDENACAO: 'Ordenação',
  ASSOCIACAO: 'Associação',
  RESPOSTA_CURTA: 'Resposta curta',
}

/** Questão que não é de uma região só, como planos e eixos. O `id` é o que o servidor usa. */
export const WHOLE_BODY = { id: 'sem-regiao', name: 'Corpo todo' }

/** O que a pessoa faz em cada tipo, dito antes das alternativas. */
export const TYPE_HINTS: Record<QuestionType, string> = {
  ESCOLHA_UNICA: 'Escolha uma alternativa.',
  ESCOLHA_MULTIPLA: 'Marque todas as certas. Só vale se marcar todas e nenhuma errada.',
  VERDADEIRO_FALSO: 'A afirmação é verdadeira ou falsa?',
  ORDENACAO: 'Ponha os itens na ordem certa com os botões de subir e descer.',
  ASSOCIACAO: 'Para cada item da esquerda, escolha o par certo.',
  RESPOSTA_CURTA: 'Escreva a resposta. Acento e maiúscula não contam.',
}

export const DIFFICULTIES: Difficulty[] = ['FACIL', 'MEDIA', 'DIFICIL']

export const DIFFICULTY_LABELS: Record<Difficulty, string> = {
  FACIL: 'Fácil',
  MEDIA: 'Média',
  DIFICIL: 'Difícil',
}

export const MODE_LABELS: Record<AttemptMode, string> = {
  ESTUDO: 'Modo estudo',
  PROVA: 'Modo prova',
}

/** Letra da alternativa pela posição na tela: A, B, C… */
export const letter = (index: number) => String.fromCharCode(65 + index)

export const percent = (part: number, whole: number) =>
  whole === 0 ? '0%' : `${Math.round((part / whole) * 100)}%`

/** Acertos com a conta escrita: "7 de 10 (70%)". */
export const score = (correct: number, total: number) => `${correct} de ${total} (${percent(correct, total)})`

/** Tempo que falta, em minutos e segundos: "12:05", ou "1:02:05" acima de uma hora. */
export function remaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = String(total % 60).padStart(2, '0')
  return hours > 0 ? `${hours}:${String(minutes).padStart(2, '0')}:${seconds}` : `${minutes}:${seconds}`
}

/** O mesmo tempo para leitor de tela, sem dois-pontos. */
export function remainingWords(ms: number): string {
  const minutes = Math.ceil(Math.max(0, ms) / 60_000)
  return minutes <= 1 ? 'menos de 1 minuto' : `${minutes} minutos`
}

export const when = (iso: string) =>
  new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

/** Move um item da lista para cima (-1) ou para baixo (+1), sem sair das pontas. */
export function move<T>(list: T[], index: number, step: -1 | 1): T[] {
  const target = index + step
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return list
  const next = [...list]
  next.splice(target, 0, ...next.splice(index, 1))
  return next
}
