import {
  type BufferAttribute,
  type BufferGeometry,
  Int8BufferAttribute,
  Mesh,
  type Object3D,
  Sphere,
  Vector3,
} from 'three'
import { acceleratedRaycast, MeshBVH } from 'three-mesh-bvh'
import type { Concept } from '../../api/client'

/** Uma malha do palco: de que conceito é, de que tecido e onde fica quando nada foi afastado. */
export interface Piece {
  id: string
  concept: Concept | undefined
  side: 'ESQUERDO' | 'DIREITO' | 'MEDIANO'
  model: string
  tissue: string
  hue: number
  mesh: Mesh
  home: Vector3
  center: Vector3
  radius: number
}

const sideOf = (id: string): Piece['side'] =>
  id.endsWith('-r') ? 'DIREITO' : id.endsWith('-l') ? 'ESQUERDO' : 'MEDIANO'

export function piecesOf(scene: Object3D, model: string, owners: ReadonlyMap<string, Concept>): Piece[] {
  scene.updateMatrixWorld(true)
  const pieces: Piece[] = []
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return
    const concept = owners.get(object.name)
    object.raycast = acceleratedRaycast
    object.geometry.computeBoundingSphere()
    const sphere = (object.geometry.boundingSphere ?? new Sphere()).clone().applyMatrix4(object.matrixWorld)
    pieces.push({
      id: object.name,
      concept,
      side: concept?.structures.find((s) => s.id === object.name)?.side ?? sideOf(object.name),
      model,
      tissue: String(object.userData.tecido ?? ''),
      hue: pieces.length,
      mesh: object,
      home: object.position.clone(),
      center: sphere.center,
      radius: sphere.radius,
    })
  })
  return pieces
}

/** A árvore que acelera o toque só é feita para a peça em que alguém passou perto. */
export function readyToTouch(geometry: BufferGeometry) {
  geometry.boundsTree ??= new MeshBVH(geometry)
}

/** Direção mais comprida da peça: a fibra do músculo corre mais ou menos por ela. */
export function addFibers({ geometry, matrixWorld }: Mesh) {
  if (geometry.hasAttribute('fibra')) return
  const position = geometry.attributes.position as BufferAttribute
  const step = Math.max(1, Math.floor(position.count / 200))
  const points: Vector3[] = []
  const middle = new Vector3()
  for (let i = 0; i < position.count; i += step) {
    const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrixWorld)
    points.push(point)
    middle.add(point)
  }
  middle.divideScalar(points.length)
  // Método da potência: multiplicar pela dispersão dos pontos aponta para o eixo principal.
  const axis = new Vector3(0.3, 1, 0.2)
  for (let turn = 0; turn < 12; turn++) {
    const next = new Vector3()
    for (const point of points) {
      const away = point.clone().sub(middle)
      next.addScaledVector(away, away.dot(axis))
    }
    if (next.lengthSq() === 0) break
    axis.copy(next.normalize())
  }
  const values = new Int8Array(position.count * 4)
  for (let i = 0; i < position.count; i++) {
    values[4 * i] = axis.x * 127
    values[4 * i + 1] = axis.y * 127
    values[4 * i + 2] = axis.z * 127
  }
  geometry.setAttribute('fibra', new Int8BufferAttribute(values, 4, true))
}

const AXIS = new Vector3(0, 0.95, 0)
// Camada de fora anda mais: o músculo se solta do osso, e a pele, do músculo.
const REACH: Record<string, number> = {
  muscular: 1.5,
  tegumentar: 2.1,
  'tegumentar-feminino': 2.1,
  articular: 1.12,
}

/** Quanto a peça se afasta na vista explodida. */
export function offsetOf(piece: Piece, explode: number): Vector3 {
  if (!explode) return new Vector3()
  const reach = REACH[piece.model] ?? 1
  const away = piece.center.clone().sub(AXIS)
  return new Vector3(away.x * 1.5, away.y * 0.85, away.z * 1.5).multiplyScalar(explode * reach)
}
