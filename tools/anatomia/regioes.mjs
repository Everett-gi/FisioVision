// Em que parte do corpo cada estrutura fica: as oito do estudo por região e, delas, as quatro do app.
import { PointIndex, pointsOf } from './geometria.mjs'

/** A primeira área de cada osso é a principal; a primeira regra que casar vence. */
export const BONE_AREAS = [
  [/hip bone/i, ['pelve', 'membro-inferior']],
  [/sacrum/i, ['pelve', 'dorso']],
  [/coccyx/i, ['pelve', 'dorso']],
  [/femur|patella|tibia|fibula|talus|calcaneus|navicular|cuboid|cuneiform|metatarsal|of foot/i, ['membro-inferior']],
  [/scapula/i, ['membro-superior', 'dorso']],
  [
    /clavicle|humerus|radius|ulna|scaphoid|lunate|triquetrum|pisiform|trapezium|trapezoid|capitate|hamate|metacarpal|phalanx/i,
    ['membro-superior'],
  ],
  [/vertebra T/i, ['torax', 'dorso']],
  [/vertebra L/i, ['abdome', 'dorso']],
  [/vertebra C|\(C\d\)/i, ['pescoco', 'dorso']],
  [/rib|sternum|xiphoid/i, ['torax']],
  [/hyoid/i, ['pescoco']],
  [/./, ['cabeca']],
]

const REGION = {
  cabeca: 'cabeca-e-pescoco',
  pescoco: 'cabeca-e-pescoco',
  'membro-superior': 'membros-superiores',
  'membro-inferior': 'membros-inferiores',
}
export const mainRegion = (area) => REGION[area] ?? 'tronco'
const EVERYWHERE = ['torax', 'abdome', 'pelve', 'dorso', 'cabeca', 'pescoco', 'membro-superior', 'membro-inferior']
const TRUNK = new Set(['torax', 'abdome', 'pelve'])
const LIMB = { 'membros-superiores': 'membro-superior', 'membros-inferiores': 'membro-inferior' }

/** Vota pelos pontos da estrutura: cada um vale para a área do osso mais perto; no tronco, também pela altura. */
export function areasOf(bones) {
  const index = new PointIndex()
  const heights = new Map()
  for (const bone of bones)
    for (const { mesh } of bone.structures) {
      const points = pointsOf(mesh)
      points.forEach((point, i) => i % 4 === 0 && index.add(point, bone))
      heights.set(bone.en, points.reduce((sum, p) => sum + p[1], 0) / points.length)
    }
  const diaphragm = heights.get('Vertebra T10')
  const inlet = Math.max(...pointsOf(bones.find((b) => b.en === 'Sacrum').structures[0].mesh).map((p) => p[1]))

  const areaAt = (point) => {
    const near = index.nearest(point)
    if (!near) return 'abdome'
    const [area] = near.tag.areas
    if (!TRUNK.has(area) || (/rib|sternum/i.test(near.tag.en) && near.distance < 0.015)) return area
    return point[1] > diaphragm ? 'torax' : point[1] > inlet ? 'abdome' : 'pelve'
  }

  return (concept) => {
    if (concept.structures[0].model === 'tegumentar-feminino') return EVERYWHERE
    const votes = new Map()
    for (const { mesh } of concept.structures) {
      // Um voto por cubo de 1 cm: trecho com muito detalhe não pesa mais que trecho liso.
      const cells = new Map(pointsOf(mesh).map((point) => [point.map((v) => Math.floor(v * 100)).join(), point]))
      const step = Math.max(1, Math.floor(cells.size / 200))
      ;[...cells.values()].forEach((point, i) => {
        if (i % step) return
        const area = areaAt(point)
        votes.set(area, (votes.get(area) ?? 0) + 1)
      })
    }
    const total = [...votes.values()].reduce((a, b) => a + b, 0)
    // Peitoral, trapézio e platisma encostam na clavícula e na escápula, mas quem estuda o braço não os quer na frente.
    const visitor = (area) => /^membro-/.test(area) && /^muscles--/.test(concept.id) && LIMB[concept.region] !== area
    const areas = [...votes]
      .filter(([area, n]) => n / total >= (visitor(area) ? 0.55 : 0.22))
      .sort((a, b) => b[1] - a[1])
      .map(([area]) => area)
    if (!areas.length) areas.push([...votes].sort((a, b) => b[1] - a[1])[0][0])
    // Músculo e ligamento já têm região pela terminologia: ela manda quando os pontos caem do lado de cá da fronteira.
    const limb = LIMB[concept.region]
    if (limb && !areas.includes(limb)) areas.unshift(limb)
    const number = concept.pt?.page ?? 0
    const back = (number >= 2224 && number <= 2296) || (number >= 1670 && number <= 1700) || number >= 7154
    if (back && /^(muscles|joints)--/.test(concept.id) && !areas.includes('dorso')) areas.push('dorso')
    return areas
  }
}
