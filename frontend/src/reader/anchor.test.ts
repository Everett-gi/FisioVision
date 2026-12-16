import { describe, expect, it } from 'vitest'
import { capture, locate } from './anchor'

const page = 'origem no úmero. inserção no rádio. origem no úmero, de novo.'

describe('âncora de destaque', () => {
  it('acha o trecho na posição guardada', () => {
    const saved = capture(page, 17, 35)
    expect(saved.quote).toBe('inserção no rádio.')
    expect(locate(page, saved)).toEqual({ start: 17, end: 35 })
  })

  it('quando o texto mudou de lugar, usa o contexto para escolher a ocorrência certa', () => {
    const saved = capture(page, 36, 52)
    expect(saved.quote).toBe('origem no úmero,')
    const moved = `Cabeçalho novo. ${page}`
    expect(locate(moved, saved)).toEqual({ start: 52, end: 68 })
    const second = capture(page, 36, 51)
    const found = locate(`xx ${page}`, second)
    expect(found && `xx ${page}`.slice(found.start, found.end)).toBe('origem no úmero')
    expect(found?.start).toBe(39)
  })

  it('sem a citação no texto, não marca nada', () => {
    expect(locate(page, { quote: 'tíbia', startOffset: 3 })).toBeNull()
    expect(locate(page, { quote: '' })).toBeNull()
  })
})
