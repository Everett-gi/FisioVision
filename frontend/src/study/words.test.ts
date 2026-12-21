import { describe, expect, it } from 'vitest'
import { interval, items, pages, reason } from './words'

describe('interval', () => {
  it('fala como gente', () => {
    expect(interval(20)).toBe('menos de 1 min')
    expect(interval(60)).toBe('1 min')
    expect(interval(330)).toBe('6 min')
    expect(interval(3 * 3600)).toBe('3 horas')
    expect(interval(86_400)).toBe('1 dia')
    expect(interval(8 * 86_400)).toBe('8 dias')
    expect(interval(61 * 86_400)).toBe('2 meses')
    expect(interval(365 * 86_400)).toBe('1 ano')
    expect(interval(2.5 * 365 * 86_400)).toBe('2,5 anos')
  })
})

describe('reason', () => {
  it('diz por que o cartão está na fila', () => {
    expect(reason({ kind: 'NOVO', overdueDays: 0 })).toBe('Cartão novo.')
    expect(reason({ kind: 'APRENDENDO', overdueDays: 0, step: 2, steps: 2 })).toBe(
      'Aprendendo: passo 2 de 2.',
    )
    expect(reason({ kind: 'REVISAO', overdueDays: 0 })).toBe('Revisão marcada para hoje.')
    expect(reason({ kind: 'REVISAO', overdueDays: 1 })).toBe('Revisão atrasada 1 dia.')
    expect(reason({ kind: 'REVISAO', overdueDays: 3 })).toBe('Revisão atrasada 3 dias.')
  })
})

describe('pages', () => {
  it('junta intervalo de páginas', () => {
    expect(pages(37, 37)).toBe('p. 37')
    expect(pages(37, 38)).toBe('p. 37–38')
    expect(items(37, 37)).toBe('item 37')
    expect(items(37, 38)).toBe('itens 37–38')
  })
})
