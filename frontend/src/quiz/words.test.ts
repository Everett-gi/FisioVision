import { describe, expect, it } from 'vitest'
import { letter, move, percent, remaining, remainingWords, score } from './words'

describe('palavras dos questionários', () => {
  it('escreve a nota com a conta', () => {
    expect(score(7, 10)).toBe('7 de 10 (70%)')
    expect(percent(1, 3)).toBe('33%')
    expect(percent(0, 0)).toBe('0%')
  })

  it('mostra o tempo que falta', () => {
    expect(remaining(65_000)).toBe('1:05')
    expect(remaining(3_725_000)).toBe('1:02:05')
    expect(remaining(-5)).toBe('0:00')
    expect(remainingWords(30_000)).toBe('menos de 1 minuto')
    expect(remainingWords(125_000)).toBe('3 minutos')
  })

  it('nomeia alternativas e move itens sem sair da lista', () => {
    expect([0, 1, 2].map(letter)).toEqual(['A', 'B', 'C'])
    expect(move(['a', 'b', 'c'], 0, 1)).toEqual(['b', 'a', 'c'])
    expect(move(['a', 'b', 'c'], 0, -1)).toEqual(['a', 'b', 'c'])
    expect(move(['a', 'b', 'c'], 2, 1)).toEqual(['a', 'b', 'c'])
  })
})
