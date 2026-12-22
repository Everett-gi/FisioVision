// Distância de cada ponto de um vaso ou nervo até a origem dele (coração, medula), andando por dentro da rede.
// O palco usa isso para mover o sangue e os impulsos no sentido certo.
import { distance, PointIndex, pointsOf } from './geometria.mjs'

/** Vizinhos de cada vértice e os pedaços soltos da malha. */
function graphOf(mesh) {
  const points = pointsOf(mesh)
  const edges = points.map(() => new Set())
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const corner = mesh.indices.slice(i, i + 3)
    for (const a of corner) for (const b of corner) if (a !== b) edges[a].add(b)
  }
  const seen = new Uint8Array(points.length)
  const pieces = []
  for (let start = 0; start < points.length; start++) {
    if (seen[start]) continue
    const piece = [start]
    seen[start] = 1
    for (const at of piece)
      for (const next of edges[at])
        if (!seen[next]) {
          seen[next] = 1
          piece.push(next)
        }
    pieces.push(piece)
  }
  return { points, edges, pieces }
}

/** Menor caminho por dentro da malha, a partir de um vértice. Fila simples por faixas de 1 mm. */
function spread(graph, result, start, initial) {
  const buckets = []
  const put = (vertex, value) => {
    const slot = Math.floor((value - initial) * 1000)
    if (buckets[slot]) buckets[slot].push(vertex)
    else buckets[slot] = [vertex]
  }
  result[start] = initial
  put(start, initial)
  for (let slot = 0; slot < buckets.length; slot++) {
    for (const at of buckets[slot] ?? []) {
      for (const next of graph.edges[at]) {
        const value = result[at] + distance(graph.points[at], graph.points[next])
        if (value < result[next] - 1e-6) {
          result[next] = value
          put(next, value)
        }
      }
    }
  }
}

/** Até esta distância dois vasos contam como ligados; acima disso, só se não sobrar nada mais perto. */
const TOUCHING = 0.02

/** Nada mais encosta na rede: liga o pedaço solto menos distante, medindo com poucos pontos. */
function bridge(pending, reached) {
  const sample = reached.filter((_, i) => i % 25 === 0)
  for (const piece of pending)
    for (const vertex of piece.probe.filter((_, i) => i % 6 === 0))
      for (const [point, value] of sample) {
        const gap = distance(piece.graph.points[vertex], point)
        if (gap < piece.gap) Object.assign(piece, { gap, start: vertex, from: value + gap })
      }
  const best = Math.min(...pending.map((piece) => piece.gap))
  for (const piece of pending) if (piece.gap > best) piece.gap = Number.POSITIVE_INFINITY
}

/**
 * Cresce a rede a partir das raízes, sempre pelo pedaço solto mais perto do que já foi alcançado.
 * @param meshes Map id → malha
 * @param roots pontos de onde o caminho começa
 * @returns Map id → Float32Array com a distância de cada vértice, em metros
 */
export function flowFrom(meshes, roots) {
  const pending = []
  const result = new Map()
  for (const [id, mesh] of meshes) {
    const graph = graphOf(mesh)
    const values = new Float32Array(graph.points.length).fill(Number.POSITIVE_INFINITY)
    result.set(id, values)
    for (const piece of graph.pieces) {
      // Para medir a distância até a rede bastam alguns pontos; para andar por dentro, todos.
      const step = Math.max(1, Math.floor(piece.length / 60))
      pending.push({ graph, values, piece, probe: piece.filter((_, i) => i % step === 0), gap: Infinity })
    }
  }
  const all = roots.map((point) => [point, 0])
  let fresh = all
  while (pending.length) {
    const index = new PointIndex()
    for (const [point, value] of fresh) index.add(point, value)
    for (const piece of pending)
      for (const vertex of piece.probe) {
        const near = index.nearest(piece.graph.points[vertex], Math.min(piece.gap, TOUCHING))
        if (near && near.distance < piece.gap)
          Object.assign(piece, { gap: near.distance, start: vertex, from: near.tag + near.distance })
      }
    if (pending.every((piece) => piece.gap === Number.POSITIVE_INFINITY)) bridge(pending, all)
    // Vários de uma vez enquanto encostam na rede; os distantes esperam, pode surgir ligação melhor.
    pending.sort((a, b) => b.gap - a.gap)
    const limit = Math.max(0.004, pending.at(-1).gap)
    fresh = []
    while (pending.length && pending.at(-1).gap <= limit) {
      const { graph, values, piece, start, from } = pending.pop()
      spread(graph, values, start, from)
      for (let i = 0; i < piece.length; i += 2) fresh.push([graph.points[piece[i]], values[piece[i]]])
    }
    all.push(...fresh)
  }
  return result
}
