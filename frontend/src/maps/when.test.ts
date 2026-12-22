import { describe, expect, it } from 'vitest'
import type { TimelineEvent } from '../api/client'
import { counting, when } from './when'

const event = (start: number, over: Partial<TimelineEvent> = {}): TimelineEvent => ({
  id: 'e',
  start,
  title: 'evento de teste',
  milestone: false,
  refs: [],
  ...over,
})

describe('data do evento na linha do tempo', () => {
  it('em anos, mostra só o número, como no calendário', () => {
    expect(when(event(1969), 'ANO')).toBe('1969')
    expect(when(event(1950, { end: 1960 }), 'ANO')).toBe('1950–1960')
  })

  it('nas outras unidades, diz qual é', () => {
    expect(when(event(6), 'SEMANA')).toBe('Semana 6')
    expect(when(event(0, { end: 2 }), 'SEMANA')).toBe('Semanas 0 a 2')
    expect(when(event(3, { end: 6 }), 'MES')).toBe('Meses 3 a 6')
    expect(when(event(1), 'DIA')).toBe('Dia 1')
  })

  it('período que acaba no dia zero, ou começa antes dele, não perde o fim', () => {
    expect(when(event(-4, { end: 0 }), 'SEMANA')).toBe('Semanas −4 a 0')
  })

  it('a data como a fonte escreve vale mais', () => {
    expect(when(event(0, { end: 2, label: 'Fase aguda' }), 'SEMANA')).toBe('Fase aguda')
  })

  it('diz em que unidade conta e a partir de quando; em anos do calendário, não precisa', () => {
    expect(counting({ unit: 'SEMANA', since: 'dia da cirurgia' })).toBe(
      'Conta em semanas, a partir de: dia da cirurgia.',
    )
    expect(counting({ unit: 'ANO' })).toBeUndefined()
  })
})
