import { describe, expect, it } from 'vitest'
import { clockOf, parseClock, parseVtt } from './vtt'

describe('legenda e tempo', () => {
  it('lê as falas do WebVTT sem as etiquetas', () => {
    const vtt =
      'WEBVTT\n\n1\n00:00:01.000 --> 00:00:03.500 align:start\n<v Ana>Primeira</v> fala\n\n00:01:02.250 --> 00:01:04.000\nSegunda\nlinha\n'
    expect(parseVtt(vtt)).toEqual([
      { start: 1000, end: 3500, text: 'Primeira fala' },
      { start: 62250, end: 64000, text: 'Segunda linha' },
    ])
  })

  it('escreve e lê o relógio', () => {
    expect(clockOf(65_000)).toBe('1:05')
    expect(clockOf(3_725_000)).toBe('1:02:05')
    expect(parseClock('1:05')).toBe(65_000)
    expect(parseClock('65')).toBe(65_000)
    expect(parseClock('1:x')).toBeNull()
  })
})
