import { beforeEach, describe, expect, it } from 'vitest'
import { readPlace } from './address'
import { useLab } from './store'

const lab = () => useLab.getState()
const points = () => [...lab().points].sort()

describe('acidentes à vista no osso', () => {
  beforeEach(() => {
    lab().reset()
    lab().select('skeleton--maxilla')
  })

  it('o osso abre sem nenhum ponto', () => {
    expect(points()).toEqual([])
    expect(lab().landmark).toBeUndefined()
  })

  it('cada toque mostra ou esconde um, e o último mostrado leva a câmera', () => {
    lab().togglePoint('a')
    lab().togglePoint('b')
    expect(points()).toEqual(['a', 'b'])
    expect(lab().landmark).toBe('b')

    lab().togglePoint('a')
    expect(points()).toEqual(['b'])
    expect(lab().landmark).toBe('b')

    lab().togglePoint('b')
    expect(points()).toEqual([])
    expect(lab().landmark).toBeUndefined()
  })

  it('mostrar todos volta a câmera para o osso inteiro, e esconder todos limpa', () => {
    lab().togglePoint('a')
    lab().showPoints(['a', 'b', 'c'])
    expect(points()).toEqual(['a', 'b', 'c'])
    expect(lab().landmark).toBeUndefined()

    lab().showPoints([])
    expect(points()).toEqual([])
  })

  it('outro osso começa limpo, e a busca por um acidente já mostra o ponto dele', () => {
    lab().showPoints(['a', 'b'])
    lab().select('skeleton--femur', undefined, 'trocanter')
    expect(points()).toEqual(['trocanter'])
    lab().select('skeleton--maxilla')
    expect(points()).toEqual([])
  })

  it('o endereço mostra o acidente que ele cita, e voltar ao mesmo lugar não apaga os outros', () => {
    const place = readPlace({ estrutura: 'skeleton--maxilla', acidente: 'a' })
    lab().go(place)
    expect(points()).toEqual(['a'])
    lab().togglePoint('b')
    lab().go({ ...place, landmark: 'b' })
    expect(points()).toEqual(['a', 'b'])
    lab().go({ ...place, selected: 'skeleton--femur', landmark: undefined })
    expect(points()).toEqual([])
  })
})
