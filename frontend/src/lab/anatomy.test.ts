import { describe, expect, it } from 'vitest'
import type { Concept } from '../api/client'
import { displayName, isMuscle, listConcepts, modelBones, search } from './anatomy'

const concept = (id: string, over: Partial<Concept> = {}): Concept => ({
  id,
  englishName: id,
  latinName: null,
  portugueseName: null,
  otherNames: [],
  regionId: 'membros-superiores',
  areas: ['membro-superior'],
  modelSourceId: null,
  structures: [{ id: `${id}-l`, modelId: 'esqueletico', side: 'ESQUERDO' }],
  landmarks: [],
  ...over,
})
const cited = (name: string) => ({ name, sourceId: 'guia', page: 43, state: 'EM_REVISAO' as const })
const landmark = (id: string, name: string) => ({
  id,
  name,
  sourceId: 'ta2',
  page: 1364,
  at: null,
  view: null,
})

const humerus = concept('humerus', { latinName: 'Humerus', portugueseName: cited('Úmero') })
const femur = concept('femur', {
  portugueseName: cited('Fêmur'),
  areas: ['membro-inferior'],
  landmarks: [landmark('femur--trocanter-maior', 'Trocânter maior')],
})
const phalanx = concept('phalanx', { latinName: 'Phalanx distalis' })

describe('nome exibido', () => {
  it('prefere português citado, depois latim, depois inglês', () => {
    expect(displayName(humerus)).toEqual({ text: 'Úmero', lang: 'pt-BR' })
    expect(displayName(phalanx)).toEqual({ text: 'Phalanx distalis', lang: 'la' })
    expect(displayName(concept('patella'))).toEqual({ text: 'patella', lang: 'en' })
  })
})

describe('busca', () => {
  const all = [phalanx, femur, humerus]
  const ids = (text: string) => search(all, text).map((f) => f.landmark?.id ?? f.concept.id)

  it('ignora acento e acha por qualquer idioma', () => {
    expect(ids('umero')).toEqual(['humerus'])
    expect(ids('distalis phal')).toEqual(['phalanx'])
    expect(ids('  ')).toEqual([])
  })

  it('acha pelo outro nome', () => {
    const tibial = concept('mcl', { otherNames: ['Ligamento colateral medial'] })
    expect(search([humerus, tibial], 'colateral medial')).toEqual([{ concept: tibial }])
  })

  it('acha o acidente e diz de que osso é', () => {
    expect(search(all, 'trocanter')).toEqual([{ concept: femur, landmark: femur.landmarks[0] }])
  })

  it('põe antes quem começa com o que foi digitado', () => {
    const nerve = concept('nerve', { portugueseName: cited('Nervo radial') })
    const radius = concept('radius', { portugueseName: cited('Radial longo') })
    expect(search([nerve, radius], 'radial').map((f) => f.concept.id)).toEqual(['radius', 'nerve'])
  })
})

describe('índice', () => {
  it('lista um sistema por vez, com nome citado antes, e respeita a região', () => {
    const nerve = concept('nerve', { structures: [{ id: 'n', modelId: 'nervoso', side: 'MEDIANO' }] })
    const all = [phalanx, nerve, humerus, femur]
    expect(listConcepts(all, 'esqueletico').map((c) => c.id)).toEqual(['femur', 'humerus', 'phalanx'])
    expect(listConcepts(all, 'esqueletico', ['membro-inferior'])).toEqual([femur])
    expect(listConcepts(all, 'nervoso')).toEqual([nerve])
  })
})

describe('músculo de verdade', () => {
  it('não conta o que só envolve ou prende', () => {
    const of = (englishName: string) =>
      concept('x', { englishName, structures: [{ id: 'x', modelId: 'muscular', side: 'DIREITO' }] })
    expect(isMuscle(of('Biceps brachii'))).toBe(true)
    expect(isMuscle(of('Calcaneal tendon'))).toBe(false)
    expect(isMuscle(of('Fascia lata'))).toBe(false)
    expect(isMuscle(humerus)).toBe(false)
  })
})

describe('osso que se repete', () => {
  it('aponta o osso do grupo em que o modelo marca os acidentes', () => {
    expect(modelBones(concept('skeleton--third-rib'))).toEqual(['skeleton--sixth-rib'])
    expect(modelBones(concept('skeleton--vertebra-t5'))).toEqual([
      'skeleton--vertebra-t8',
      'skeleton--vertebra-l3',
    ])
    expect(modelBones(concept('skeleton--middle-phalanx-of-second-finger-of-foot'))).toEqual([
      'skeleton--proximal-phalanx-of-third-finger-of-foot',
    ])
  })

  it('não aponta para si mesmo, nem inventa grupo para osso único ou cartilagem', () => {
    expect(modelBones(concept('skeleton--sixth-rib'))).toEqual([])
    expect(modelBones(concept('skeleton--femur'))).toEqual([])
    expect(modelBones(concept('skeleton--costal-cartilage-of-6th-rib'))).toEqual([])
    expect(modelBones(concept('joints--vertebra-c4'))).toEqual([])
  })
})
