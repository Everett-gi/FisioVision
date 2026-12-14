import { describe, expect, it } from 'vitest'
import type { Concept } from '../api/client'
import { displayName, listConcepts, lookOf, parseLayers, type View } from './anatomy'

const concept = (id: string, over: Partial<Concept> = {}): Concept => ({
  id,
  englishName: id,
  latinName: null,
  portugueseName: null,
  regionId: 'membros-superiores',
  structures: [{ id: `${id}-l`, modelId: 'skeleton', nodeName: `${id}.l`, side: 'ESQUERDO' }],
  ...over,
})
const cited = (name: string) => ({ name, sourceId: 'guia', page: 43, state: 'EM_REVISAO' as const })

const humerus = concept('humerus', { latinName: 'Humerus', portugueseName: cited('Úmero') })
const femur = concept('femur', { regionId: 'membros-inferiores', portugueseName: cited('Fêmur') })
const phalanx = concept('phalanx', { latinName: 'Phalanx distalis' })
const view: View = { layers: ['skeleton'], isolated: false, hidden: new Set() }

describe('nome exibido', () => {
  it('prefere português citado, depois latim, depois inglês', () => {
    expect(displayName(humerus)).toEqual({ text: 'Úmero', lang: 'pt-BR' })
    expect(displayName(phalanx)).toEqual({ text: 'Phalanx distalis', lang: 'la' })
    expect(displayName(concept('patella'))).toEqual({ text: 'patella', lang: 'en' })
  })
})

describe('aparência no palco', () => {
  it('sem seleção, mostra inteiro o que está na camada e na região', () => {
    expect(lookOf(humerus, view)).toBe('full')
    expect(lookOf(humerus, { ...view, region: 'membros-inferiores' })).toBe('hidden')
    expect(lookOf(humerus, { ...view, layers: ['muscles'] })).toBe('hidden')
  })

  it('com seleção, o resto vira contexto ou some quando isolado', () => {
    expect(lookOf(humerus, { ...view, selected: 'humerus' })).toBe('selected')
    expect(lookOf(femur, { ...view, selected: 'humerus' })).toBe('ghost')
    expect(lookOf(femur, { ...view, selected: 'humerus', isolated: true })).toBe('hidden')
  })

  it('a estrutura escolhida aparece mesmo com a camada desligada ou ocultada antes', () => {
    const off: View = { ...view, layers: ['joints'], selected: 'humerus', hidden: new Set(['humerus']) }
    expect(lookOf(humerus, off)).toBe('selected')
  })
})

describe('lista e busca', () => {
  const all = [phalanx, femur, humerus]

  it('ignora acento e acha por qualquer idioma', () => {
    expect(listConcepts(all, view, 'umero')).toEqual([humerus])
    expect(listConcepts(all, view, 'distalis phal')).toEqual([phalanx])
  })

  it('põe nomes citados antes dos demais', () => {
    expect(listConcepts(all, view, '').map((c) => c.id)).toEqual(['femur', 'humerus', 'phalanx'])
  })
})

describe('camadas na URL', () => {
  it('aceita só o que existe e nunca fica vazia', () => {
    expect(parseLayers('muscles,skeleton,xyz')).toEqual(['skeleton', 'muscles'])
    expect(parseLayers('xyz')).toEqual(['skeleton'])
    expect(parseLayers(undefined)).toEqual(['skeleton'])
  })
})
