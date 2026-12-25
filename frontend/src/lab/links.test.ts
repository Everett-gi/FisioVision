import { describe, expect, it } from 'vitest'
import type { Concept } from '../api/client'
import { buildGlossary, linkify } from './links'

const concept = (id: string, name: string, over: Partial<Concept> = {}): Concept => ({
  id,
  englishName: id,
  latinName: null,
  portugueseName: { name, sourceId: 'ta2', page: 1, state: 'EM_REVISAO' },
  otherNames: [],
  regionId: null,
  areas: [],
  modelSourceId: null,
  structures: [{ id: `${id}-r`, modelId: '', side: 'DIREITO' }],
  landmarks: [],
  ...over,
})
const landmark = (id: string, name: string) => ({
  id,
  name,
  sourceId: 'ta2',
  page: 1,
  at: null,
  view: null,
})

const glossary = buildGlossary({
  concepts: [
    concept('joints--acl', 'Ligamento cruzado anterior'),
    concept('joints--mcl', 'Ligamento colateral tibial', { otherNames: ['Ligamento colateral medial'] }),
    concept('joints--ankle', 'Ligamento colateral medial do tornozelo', {
      otherNames: ['Ligamento deltoide'],
    }),
    concept('joints--meniscus', 'Menisco medial'),
    concept('muscles--deltoide', 'Deltoide'),
    concept('muscles--plantaris', 'Plantar'),
    concept('organs--rectum', 'Reto'),
    concept('organs--liver', 'Fígado'),
    concept('nerves--axillary-nerve', 'Nervo axilar'),
    concept('nerves--trigeminal', 'Nervo trigêmeo (V)'),
    concept('muscles--braquial', 'Braquial'),
    concept('muscles--supraespinal', 'Supraespinal'),
    concept('skeleton--vertebra-l3', 'Vértebra L3', {
      landmarks: [landmark('l3--espinhoso', 'Processo espinhoso')],
    }),
    concept('skeleton--vertebra-c4', 'Vértebra C4', {
      landmarks: [
        landmark('c4--espinhoso', 'Processo espinhoso'),
        landmark('c4--forame', 'Forame transversário'),
      ],
    }),
    concept('skeleton--vertebra-c7', 'Vértebra C7', {
      landmarks: [
        landmark('c7--espinhoso', 'Processo espinhoso'),
        landmark('c7--forame', 'Forame transversário'),
      ],
    }),
    concept('skeleton--third-rib', '3ª costela', {
      landmarks: [landmark('r3--angulo', 'Ângulo da costela')],
    }),
    concept('skeleton--sixth-rib', '6ª costela', {
      landmarks: [landmark('r6--angulo', 'Ângulo da costela')],
    }),
    concept('muscles--trapezio', 'Trapézio'),
    concept('skeleton--trapezium', 'Trapézio'),
    concept('skeleton--humerus', 'Úmero', {
      landmarks: [landmark('humerus--maior', 'Tubérculo maior'), landmark('humerus--corpo', 'Corpo')],
    }),
    concept('skeleton--femur', 'Fêmur', {
      landmarks: [landmark('femur--maior', 'Trocanter maior'), landmark('femur--corpo', 'Corpo')],
    }),
  ],
})
const links = (text: string) =>
  linkify(text, glossary).flatMap((p) =>
    p.target ? [[p.text, p.target.acidente ?? p.target.estrutura]] : [],
  )

describe('nomes que levam ao laboratório', () => {
  it('acha a tríade do joelho, com ou sem a palavra ligamento', () => {
    expect(links('Ligamento colateral medial')).toEqual([['Ligamento colateral medial', 'joints--mcl']])
    expect(links('Menisco medial')).toEqual([['Menisco medial', 'joints--meniscus']])
    expect(links('Cruzado anterior')).toEqual([['Cruzado anterior', 'joints--acl']])
  })

  it('usa o nome mais comprido e não manda o tornozelo para o joelho', () => {
    expect(links('o ligamento colateral medial do tornozelo')).toEqual([
      ['ligamento colateral medial do tornozelo', 'joints--ankle'],
    ])
    expect(links('No tornozelo, o colateral medial é forte')).toEqual([])
    expect(links('parte do ligamento deltoide')).toEqual([['ligamento deltoide', 'joints--ankle']])
  })

  it('não confunde adjetivo nem nome repetido com estrutura', () => {
    expect(links('nervo plantar medial')).toEqual([])
    expect(links('o músculo plantar é fino')).toEqual([['músculo plantar', 'muscles--plantaris']])
    expect(links('Trapézio e corpo')).toEqual([])
    expect(links('músculo trapézio, osso trapézio')).toEqual([
      ['músculo trapézio', 'muscles--trapezio'],
      ['osso trapézio', 'skeleton--trapezium'],
    ])
  })

  it('nome de órgão que também é palavra comum só vale quando não confunde', () => {
    expect(links('Com o joelho reto, o nervo axilar e o fígado')).toEqual([
      ['nervo axilar', 'nerves--axillary-nerve'],
      ['fígado', 'organs--liver'],
    ])
  })

  it('acha o nervo craniano sem o número dele', () => {
    expect(links('Nervo trigêmeo, pelo nervo mandibular')).toEqual([['Nervo trigêmeo', 'nerves--trigeminal']])
    expect(links('Nervo trigêmeo (V)')).toEqual([['Nervo trigêmeo (V)', 'nerves--trigeminal']])
  })

  it('não troca o plexo, o vaso ou o ligamento pelo músculo de mesmo nome', () => {
    expect(links('Plexo braquial e ligamento supraespinal')).toEqual([])
    expect(links('O braquial e o músculo supraespinal')).toEqual([
      ['braquial', 'muscles--braquial'],
      ['músculo supraespinal', 'muscles--supraespinal'],
    ])
  })

  it('leva à vértebra que o texto cita, e à L3 quando ele não cita nenhuma', () => {
    const example = [['processo espinhoso', 'l3--espinhoso']]
    expect(links('O processo espinhoso é a ponta que se palpa')).toEqual(example)
    expect(links('O processo espinhoso da L3')).toEqual(example)
    expect(links('O processo espinhoso da C7 é comprido')).toEqual([['processo espinhoso', 'c7--espinhoso']])
    expect(links('O processo espinhoso da T5')).toEqual([])
    expect(links('Entre C4 e C7, o processo espinhoso muda')).toEqual([])
    expect(links('Nas vértebras torácicas, o processo espinhoso é longo')).toEqual([])
  })

  it('nome que só existe numa região vale quando o texto fala dela', () => {
    expect(links('O forame transversário das vértebras cervicais')).toEqual([
      ['forame transversário', 'c4--forame'],
    ])
  })

  it('osso que se repete: vale o típico do grupo', () => {
    expect(links('O ângulo da costela')).toEqual([['ângulo da costela', 'r6--angulo']])
  })

  it('leva ao acidente ósseo e liga cada nome uma vez só', () => {
    expect(links('Do trocanter maior do fêmur ao tubérculo maior; o fêmur de novo')).toEqual([
      ['trocanter maior', 'femur--maior'],
      ['fêmur', 'skeleton--femur'],
      ['tubérculo maior', 'humerus--maior'],
    ])
  })

  it('devolve o texto inteiro, letra por letra, e não corta palavra', () => {
    const text = 'Úmeros, deltoideo e U\u0301mero – fim.'
    const pieces = linkify(text, glossary)
    expect(pieces.map((p) => p.text).join('')).toBe(text.normalize('NFC'))
    expect(links(text)).toEqual([['Úmero', 'skeleton--humerus']])
    expect(linkify('', glossary)).toEqual([])
  })
})
