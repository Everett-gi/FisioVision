// Conta com malhas em coordenadas do corpo: metros, Y para cima, frente em +Z, lado direito em -X.
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { MeshoptDecoder, MeshoptSimplifier } from 'meshoptimizer'

await MeshoptDecoder.ready
await MeshoptSimplifier.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder })

const isLabelLine = (name) => /-lin(e|\.|$)|labels/i.test(name)

/**
 * Lê um GLB e devolve a malha de cada peça, já em coordenadas do corpo. Malha pendurada dentro de outra peça
 * fica com a peça mais próxima dela na árvore.
 * @returns {{ parts: Map<string, Mesh>, labels: { part: string, text: string, points: number[][] }[] }}
 */
export async function readParts(bytes, isPart = () => true) {
  const document = await io.readBinary(new Uint8Array(bytes))
  const parts = new Map()
  const labels = []
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh()
    if (!mesh) continue
    const chain = []
    for (let n = node; n?.getName; n = n.getParentNode()) chain.push(n.getName())
    const matrix = node.getWorldMatrix()
    const positions = []
    const indices = []
    for (const primitive of mesh.listPrimitives()) {
      const source = primitive.getAttribute('POSITION')
      const offset = positions.length / 3
      const point = [0, 0, 0]
      for (let i = 0; i < source.getCount(); i++) {
        source.getElement(i, point)
        positions.push(...transform(matrix, point))
      }
      const index = primitive.getIndices()
      const count = index ? index.getCount() : source.getCount()
      const corner = (i) => offset + (index ? index.getScalar(i) : i)
      // O lado esquerdo é o direito espelhado: o espelho vira as faces do avesso, e aqui elas voltam.
      const mirrored = isMirror(matrix)
      for (let i = 0; i < count; i += 3)
        indices.push(corner(i), corner(mirrored ? i + 2 : i + 1), corner(mirrored ? i + 1 : i + 2))
    }
    const part = chain.find(isPart)
    if (!part) continue
    if (isLabelLine(node.getName())) {
      const points = []
      for (let i = 0; i < positions.length; i += 3) points.push(positions.slice(i, i + 3))
      labels.push({ part, text: chain[1] ?? '', points })
      continue
    }
    const known = parts.get(part)
    parts.set(part, known ? join([known, { positions, indices }]) : { positions, indices })
  }
  return { parts, labels }
}

const isMirror = (m) =>
  m[0] * (m[5] * m[10] - m[6] * m[9]) - m[4] * (m[1] * m[10] - m[2] * m[9]) + m[8] * (m[1] * m[6] - m[2] * m[5]) < 0

const transform = (m, [x, y, z]) => [
  m[0] * x + m[4] * y + m[8] * z + m[12],
  m[1] * x + m[5] * y + m[9] * z + m[13],
  m[2] * x + m[6] * y + m[10] * z + m[14],
]

export function join(meshes) {
  const positions = []
  const indices = []
  for (const mesh of meshes) {
    const offset = positions.length / 3
    for (const value of mesh.positions) positions.push(value)
    for (const index of mesh.indices) indices.push(index + offset)
  }
  return { positions, indices }
}

export const pointAt = ({ positions }, i) => [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]]
export const pointsOf = (mesh) => Array.from({ length: mesh.positions.length / 3 }, (_, i) => pointAt(mesh, i))
export const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Junta vértices no mesmo lugar e tira o que sobrar: triângulo sem área, vértice sem uso. */
export function weld({ positions, indices }) {
  const seen = new Map()
  const points = []
  const remap = new Uint32Array(positions.length / 3)
  for (let i = 0; i < remap.length; i++) {
    const p = [positions[3 * i], positions[3 * i + 1], positions[3 * i + 2]]
    const key = p.map((v) => Math.round(v * 1e5)).join()
    let at = seen.get(key)
    if (at === undefined) {
      at = points.length / 3
      seen.set(key, at)
      points.push(...p)
    }
    remap[i] = at
  }
  const triangles = []
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [remap[indices[i]], remap[indices[i + 1]], remap[indices[i + 2]]]
    if (a !== b && b !== c && a !== c) triangles.push(a, b, c)
  }
  return compact({ positions: points, indices: triangles })
}

/** Vira as faces para fora quando a peça veio do avesso: o volume dela, medido pelas faces, dá negativo. */
export function outward(mesh) {
  const middle = [0, 1, 2].map((k) => {
    const values = mesh.positions.filter((_, i) => i % 3 === k)
    return values.reduce((a, b) => a + b, 0) / values.length
  })
  let volume = 0
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => sub(pointAt(mesh, mesh.indices[i + k]), middle))
    volume += dot(a, [b[1] * c[2] - b[2] * c[1], b[2] * c[0] - b[0] * c[2], b[0] * c[1] - b[1] * c[0]])
  }
  if (volume >= 0) return mesh
  const indices = mesh.indices.slice()
  for (let i = 0; i < indices.length; i += 3) [indices[i + 1], indices[i + 2]] = [indices[i + 2], indices[i + 1]]
  return { positions: mesh.positions, indices }
}

function compact({ positions, indices }) {
  const remap = new Map()
  const points = []
  const triangles = indices.map((i) => {
    if (!remap.has(i)) {
      remap.set(i, points.length / 3)
      points.push(positions[3 * i], positions[3 * i + 1], positions[3 * i + 2])
    }
    return remap.get(i)
  })
  return { positions: points, indices: triangles }
}

/** Menos triângulos sem sair mais que `error` metros da forma original. */
export function simplify(mesh, ratio, error) {
  const indices = new Uint32Array(mesh.indices)
  const target = Math.max(3 * 8, Math.floor((indices.length * ratio) / 3) * 3)
  if (indices.length <= target) return mesh
  const [kept] = MeshoptSimplifier.simplify(indices, new Float32Array(mesh.positions), 3, target, error, [
    'ErrorAbsolute',
  ])
  return kept.length ? compact({ positions: mesh.positions, indices: Array.from(kept) }) : mesh
}

/** Normais suaves, com peso pela área de cada face. */
export function normalsOf({ positions, indices }) {
  const normals = new Float32Array(positions.length)
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i] * 3, indices[i + 1] * 3, indices[i + 2] * 3]
    const u = [0, 1, 2].map((k) => positions[b + k] - positions[a + k])
    const v = [0, 1, 2].map((k) => positions[c + k] - positions[a + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    for (const corner of [a, b, c]) for (let k = 0; k < 3; k++) normals[corner + k] += n[k]
  }
  for (let i = 0; i < normals.length; i += 3) {
    const length = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1
    for (let k = 0; k < 3; k++) normals[i + k] /= length
  }
  return normals
}

/** Busca do ponto mais próximo, por caixas de 1 cm. Cada ponto leva um rótulo (de que peça ele é). */
export class PointIndex {
  #cells = new Map()
  #size = 0.01

  add(point, tag) {
    const key = point.map((v) => Math.floor(v / this.#size)).join()
    const cell = this.#cells.get(key)
    if (cell) cell.push([point, tag])
    else this.#cells.set(key, [[point, tag]])
  }

  /** @returns {{ distance: number, point: number[], tag: any } | null} */
  nearest(point, reach = 0.3) {
    const [cx, cy, cz] = point.map((v) => Math.floor(v / this.#size))
    let best = null
    for (let ring = 0; ring * this.#size <= reach; ring++) {
      if (best && best.distance <= (ring - 1) * this.#size) break
      for (let x = -ring; x <= ring; x++)
        for (let y = -ring; y <= ring; y++) {
          const edge = Math.abs(x) === ring || Math.abs(y) === ring
          for (let z = -ring; z <= ring; z += edge || ring === 0 ? 1 : 2 * ring) {
            for (const [candidate, tag] of this.#cells.get(`${cx + x},${cy + y},${cz + z}`) ?? []) {
              const d = distance(candidate, point)
              if (!best || d < best.distance) best = { distance: d, point: candidate, tag }
            }
          }
        }
    }
    return best && best.distance <= reach ? best : null
  }
}

/** Ponto mais próximo na superfície, e não só nos vértices: em osso liso os vértices ficam longe uns dos outros. */
export function nearestOnSurface(point, mesh) {
  let best = { distance: Number.POSITIVE_INFINITY, point: null }
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const found = closestOnTriangle(
      point,
      pointAt(mesh, mesh.indices[i]),
      pointAt(mesh, mesh.indices[i + 1]),
      pointAt(mesh, mesh.indices[i + 2]),
    )
    const d = distance(found, point)
    if (d < best.distance) best = { distance: d, point: found }
  }
  return best
}

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const along = (a, d, t) => [a[0] + d[0] * t, a[1] + d[1] * t, a[2] + d[2] * t]

// Ericson, Real-Time Collision Detection, 5.1.5: em qual das sete regiões do triângulo o ponto cai.
function closestOnTriangle(p, a, b, c) {
  const [ab, ac, ap] = [sub(b, a), sub(c, a), sub(p, a)]
  const [d1, d2] = [dot(ab, ap), dot(ac, ap)]
  if (d1 <= 0 && d2 <= 0) return a
  const bp = sub(p, b)
  const [d3, d4] = [dot(ab, bp), dot(ac, bp)]
  if (d3 >= 0 && d4 <= d3) return b
  const vc = d1 * d4 - d3 * d2
  if (vc <= 0 && d1 >= 0 && d3 <= 0) return along(a, ab, d1 / (d1 - d3))
  const cp = sub(p, c)
  const [d5, d6] = [dot(ab, cp), dot(ac, cp)]
  if (d6 >= 0 && d5 <= d6) return c
  const vb = d5 * d2 - d1 * d6
  if (vb <= 0 && d2 >= 0 && d6 <= 0) return along(a, ac, d2 / (d2 - d6))
  const va = d3 * d6 - d5 * d4
  if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) return along(b, sub(c, b), (d4 - d3) / (d4 - d3 + (d5 - d6)))
  const total = va + vb + vc
  return along(along(a, ab, vb / total), ac, vc / total)
}
