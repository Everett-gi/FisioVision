import { describe, expect, it } from 'vitest'
import { readPlace, readShown, writePlace } from './address'

describe('endereço do laboratório', () => {
  it('vai e volta sem perder nada', () => {
    const search = {
      regiao: 'membro-superior',
      camadas: 'esqueletico.25,nervoso',
      estrutura: 'nerves--median-nerve',
      lado: 'direito',
      acidente: undefined,
      corpo: 'feminino',
    }
    expect(writePlace(readPlace(search))).toEqual(search)
  })

  it('sem nada, abre no esqueleto, e isso não suja o endereço', () => {
    const place = readPlace({})
    expect(place.shown).toEqual({ esqueletico: 1 })
    expect(Object.values(writePlace(place)).filter(Boolean)).toEqual([])
  })

  it('entende os links de antes, com três camadas e as quatro regiões do app', () => {
    const place = readPlace({ camadas: 'skeleton,muscles', regiao: 'tronco' })
    expect(place.shown).toEqual({ esqueletico: 1, muscular: 1 })
    expect(place.areas).toEqual(['torax', 'dorso', 'abdome', 'pelve'])
    expect(writePlace(place).regiao).toBe('tronco')
  })

  it('valor inventado vira o padrão', () => {
    expect(readShown('xyz,nada.40')).toBeUndefined()
    expect(readShown('muscular.900')).toEqual({ muscular: 1 })
    const place = readPlace({ regiao: 'rabo', lado: 'cima', corpo: 'x' })
    expect([place.areas, place.side, place.body]).toEqual([[], undefined, 'masculino'])
  })
})
