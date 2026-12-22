// O Z-Anatomy pinta no osso a área em que cada músculo se prende. Aqui cada área ganha o músculo e o osso dela.
import { PointIndex, pointsOf } from './geometria.mjs'

// Nome da área que não é o do músculo no modelo: abreviado, com erro de digitação ou de um grupo inteiro.
const ALIASES = [
  [/triceps surae/i, ['Lateral head of gastrocnemius', 'Medial head of gastrocnemius', 'Soleus']],
  [/iliopsoas/i, ['Iliacus', 'Psoas major']],
  [/quadriceps femoris|patellar tendon/i, ['Rectus femoris', 'Vastus lateralis', 'Vastus medialis', 'Vastus intermedius']],
  [/erector spinae/i, ['Iliocostalis lumborum', 'Longissimus thoracis']],
  [/ext\. and int\. abd/i, ['External abdominal oblique', 'Internal abdominal oblique', 'Transversus abdominis', 'Rectus abdominis']],
  [/solear/i, ['Soleus']],
  [/long head of biceps brachi\b/i, ['Long head of biceps brachii']],
  [/dorsal interosseus muscles.*metacarpal/i, ['Dorsal interossei muscles of hand']],
  [/plantar interosse/i, ['Plantar interossei']],
  [/coracoradialis|bracioradialis/i, ['Brachioradialis']],
  [/extensor radialis longus/i, ['Extensor carpi radialis longus']],
  [/extensor radialis brevis/i, ['Extensor carpi radialis brevis']],
  [/buccinator/i, ['Bucinator']],
  // O modelo dá ao lateral as áreas da maxila e do palatino. As fontes do app as dão ao medial.
  [/lateral pterygoid muscle\W+(maxillar|palatine)/i, ['Medial pterygoid']],
  [/transverse abdominal/i, ['Transversus abdominis']],
  [/scalene anterior/i, ['Scalenus anterior']],
  [/scalenus medius and posterior/i, ['Scalenus medius', 'Scalenus posterior']],
  [/lat\. head of gastro/i, ['Lateral head of gastrocnemius']],
  [/med\. head of gastro/i, ['Medial head of gastrocnemius']],
  [/head of add\. hallucis/i, ['Transverse head of adductor hallucis', 'Oblique head of adductor hallucis']],
  [/extensor digitorum longus & brevis/i, ['Extensor digitorum longus', 'Extensor digitorum brevis']],
  [/ext\. digitorum & indicis|extensor digitorum&extensor indicis/i, ['Extensor digitorum', 'Extensor indicis']],
]
const NOISE = /^(muscle|muscles|of|on|the|and|insertion|insertions|part|in|to|origin|ending|bone|hand|foot|head)$/
const words = (text) =>
  text
    .toLowerCase()
    .replace(/interosseus/g, 'interosseous')
    .split(/[^a-z]+/)
    .filter((word) => word.length > 2 && !NOISE.test(word))

export function attachmentsOf(patches, structures, conceptOf) {
  const muscles = structures.filter((s) => s.model === 'muscular' && (s.tissue === 'musculo' || s.tissue === 'tendao'))
  const bones = structures.filter((s) => s.model === 'esqueletico')
  const bonePoints = { DIREITO: new PointIndex(), ESQUERDO: new PointIndex(), MEDIANO: new PointIndex() }
  for (const bone of bones)
    for (const point of pointsOf(bone.mesh))
      for (const side of bone.side === 'MEDIANO' ? Object.keys(bonePoints) : [bone.side, 'MEDIANO'])
        bonePoints[side].add(point, bone)

  // "Bíceps braquial" no nome da área vale para o conceito inteiro; "cabeça longa do bíceps" vale para a parte.
  const named = muscles.flatMap((muscle) => {
    const parts = conceptOf.get(muscle.id).structures.map((s) => words(s.en))
    const shared = parts[0].filter((word) => parts.every((part) => part.includes(word)))
    return [words(muscle.en), shared].map((own) => ({ m: muscle, own }))
  })
  const lost = []
  const result = patches.flatMap((patch) => {
    const alias = ALIASES.find(([rule]) => rule.test(patch.en))?.[1]
    const name = new Set(words(patch.en))
    const wanted = new Set(
      (alias ?? [null]).flatMap((target) => {
        // Entre os músculos cujo nome inteiro cabe no nome da área, fica o mais específico.
        const fits = named.filter(
          ({ m, own }) =>
            own.length && (target ? m.en.startsWith(target) : own.every((word) => name.has(word))),
        )
        const best = Math.max(...fits.map(({ own }) => own.length))
        return fits.filter(({ own }) => own.length === best).map(({ m }) => conceptOf.get(m.id).id)
      }),
    )
    const points = pointsOf(patch.mesh)
    const votes = new Map()
    for (const point of points) {
      const near = bonePoints[patch.side].nearest(point, 0.02)
      if (near) votes.set(near.tag, [...(votes.get(near.tag) ?? []), near.point])
    }
    const [bone, touching] = [...votes].sort((a, b) => b[1].length - a[1].length)[0] ?? []
    if (!wanted.size || !bone) {
      lost.push(patch.en)
      return []
    }
    const middle = [0, 1, 2].map((k) => points.reduce((sum, p) => sum + p[k], 0) / points.length)
    const at = touching.reduce((a, b) =>
      Math.hypot(...a.map((v, k) => v - middle[k])) <= Math.hypot(...b.map((v, k) => v - middle[k])) ? a : b,
    )
    return {
      id: patch.id,
      muscles: [...wanted],
      bone: conceptOf.get(bone.id).id,
      side: patch.side,
      at: at.map((v) => Number(v.toFixed(4))),
    }
  })
  if (lost.length) console.warn(`  áreas sem músculo ou osso certo: ${[...new Set(lost)].join('; ')}`)
  return result
}
