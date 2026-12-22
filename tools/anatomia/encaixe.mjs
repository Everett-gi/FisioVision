// O Atlas Anatômico e o Z-Anatomy partem do mesmo corpo (BodyParts3D), com escala e origem um pouco diferentes.
// O encaixe sai de ossos que os dois têm, por mínimos quadrados.
const PAIRS = [
  ['femur', 'femur'],
  ['hip-bone', 'osso-do-quadril'],
  ['tibia', 'tibia'],
  ['humerus', 'umero'],
  ['radius', 'radio'],
  ['scapula', 'escapula'],
  ['clavicle', 'clavicula'],
  ['patella', 'patela'],
  ['talus', 'talus'],
  ['sixth-rib', 'costela-6'],
  ['first-rib', 'costela-1'],
  ['zygomatic-bone', 'osso-zigomatico'],
  ['parietal-bone', 'osso-parietal'],
].flatMap(([ours, theirs]) => [
  [`${ours}-r`, `${theirs}__D`],
  [`${ours}-l`, `${theirs}__E`],
])
PAIRS.push(['mandible', 'mandibula'], ['atlas-c1', 'atlas-c1'], ['vertebra-l3', 'vertebra-l3'], ['vertebra-t8', 'vertebra-t8'])

const boxOf = ({ positions }) => {
  const box = [
    [Infinity, Infinity, Infinity],
    [-Infinity, -Infinity, -Infinity],
  ]
  positions.forEach((value, i) => {
    box[0][i % 3] = Math.min(box[0][i % 3], value)
    box[1][i % 3] = Math.max(box[1][i % 3], value)
  })
  return box
}

/** Escala e deslocamento de um eixo que levam `xs` a `ys`. */
function line(xs, ys) {
  const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length
  const [mx, my] = [mean(xs), mean(ys)]
  const scale =
    xs.reduce((sum, x, i) => sum + (x - mx) * (ys[i] - my), 0) / xs.reduce((sum, x) => sum + (x - mx) ** 2, 0)
  return [scale, my - scale * mx]
}

export function fitBodies(theirs, ours) {
  const corners = PAIRS.flatMap(([a, b]) => {
    const [to, from] = [boxOf(ours.get(`skeleton--${a}`)), boxOf(theirs.get(b))]
    return [0, 1].map((end) => ({ from: from[end], to: to[end] }))
  })
  const axes = [0, 1, 2].map((k) => line(corners.map((c) => c.from[k]), corners.map((c) => c.to[k])))
  const move = (point) => point.map((value, k) => axes[k][0] * value + axes[k][1])
  const errors = corners.map((c) => Math.hypot(...move(c.from).map((v, k) => v - c.to[k]))).sort((a, b) => a - b)
  const middle = errors[errors.length >> 1]
  console.log(`  erro do encaixe: ${(middle * 1000).toFixed(1)} mm no meio, ${(errors.at(-1) * 1000).toFixed(1)} mm no pior ponto`)
  if (middle > 0.004) throw new Error('Os dois corpos não encaixam mais: confira a versão dos modelos')
  return ({ positions, indices }) => ({
    positions: positions.map((value, i) => axes[i % 3][0] * value + axes[i % 3][1]),
    indices,
  })
}
