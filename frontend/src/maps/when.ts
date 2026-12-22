import type { DiagramBody, TimelineEvent, TimelineUnit } from '../api/client'

export const UNITS: Record<TimelineUnit, { one: string; many: string }> = {
  ANO: { one: 'Ano', many: 'Anos' },
  MES: { one: 'Mês', many: 'Meses' },
  SEMANA: { one: 'Semana', many: 'Semanas' },
  DIA: { one: 'Dia', many: 'Dias' },
}

const number = (n: number) => String(n).replace('-', '−')

/** A data do evento: como a fonte escreve ou, sem isso, o número na unidade da linha. */
export function when(event: TimelineEvent, unit: TimelineUnit): string {
  if (event.label) return event.label
  const { start } = event
  const end = event.end ?? start
  if (unit === 'ANO') return end === start ? number(start) : `${number(start)}–${number(end)}`
  return end === start
    ? `${UNITS[unit].one} ${number(start)}`
    : `${UNITS[unit].many} ${number(start)} a ${number(end)}`
}

/** "Semana 6" só faz sentido dizendo de quê. Ano do calendário não precisa. */
export function counting({ unit, since }: Pick<DiagramBody, 'unit' | 'since'>): string | undefined {
  if (unit === 'ANO' || !since) return undefined
  return `Conta em ${UNITS[unit].many.toLowerCase()}, a partir de: ${since}.`
}
