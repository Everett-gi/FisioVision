import type { CardField, DueInfo, Rating } from '../api/client'

export const FIELD_LABELS: Record<CardField, string> = {
  ORIGEM: 'Origem',
  INSERCAO: 'Inserção',
  ACAO: 'Ação',
  INERVACAO: 'Inervação',
  SAI: 'De onde sai',
  MOVE: 'O que move',
  SENTE: 'O que sente',
  LESAO: 'Na lesão',
  VEM: 'De onde vem',
  IRRIGA: 'O que irriga',
  ONDE: 'Onde fica',
  FUNCAO: 'Função',
  UNE: 'O que une',
  LIMITA: 'O que limita ou segura',
  ARTICULA: 'Com quem se articula',
  DRENA: 'O que drena',
  MANDA: 'Para onde manda',
  PRODUZ: 'O que produz',
  ENVOLVE: 'O que envolve ou protege',
  LIMITES: 'Limites',
  EMBAIXO: 'O que há embaixo',
}

export const FIELDS = Object.keys(FIELD_LABELS) as CardField[]

export const RATINGS: { rating: Rating; label: string; key: string }[] = [
  { rating: 'ERREI', label: 'Errei', key: '1' },
  { rating: 'DIFICIL', label: 'Difícil', key: '2' },
  { rating: 'BOM', label: 'Bom', key: '3' },
  { rating: 'FACIL', label: 'Fácil', key: '4' },
]

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** Quanto falta até o cartão voltar, como gente fala: "10 min", "3 dias", "2 meses". */
export function interval(seconds: number): string {
  const minutes = Math.round(seconds / 60)
  if (minutes < 1) return 'menos de 1 min'
  if (minutes < 60) return `${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return plural(hours, 'hora', 'horas')
  const days = Math.round(seconds / 86_400)
  if (days < 31) return plural(days, 'dia', 'dias')
  const months = Math.round(days / 30.4)
  if (months < 12) return plural(months, 'mês', 'meses')
  const years = Math.round((days / 365) * 10) / 10
  return `${String(years).replace('.', ',')} ${years === 1 ? 'ano' : 'anos'}`
}

/** Por que este cartão está aqui agora (plano mestre, 3.5: mostrar a razão de a revisão estar pendente). */
export function reason(due: DueInfo): string {
  switch (due.kind) {
    case 'NOVO':
      return 'Cartão novo.'
    case 'APRENDENDO':
      return due.step && due.steps ? `Aprendendo: passo ${due.step} de ${due.steps}.` : 'Aprendendo.'
    case 'REAPRENDENDO':
      return 'Você errou na última revisão. Ele volta algumas vezes até firmar.'
    case 'REVISAO':
      return due.overdueDays > 0
        ? `Revisão atrasada ${plural(due.overdueDays, 'dia', 'dias')}.`
        : 'Revisão marcada para hoje.'
  }
}

export function pages(start: number, end: number): string {
  return start === end ? `p. ${start}` : `p. ${start}–${end}`
}

export function items(start: number, end: number): string {
  return start === end ? `item ${start}` : `itens ${start}–${end}`
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}

export function minutes(ms: number): string {
  const total = Math.round(ms / 60_000)
  return total < 1 ? 'menos de 1 min' : `${total} min`
}
