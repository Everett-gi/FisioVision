// Escreve um GLB com uma peça por nó. O nome do nó é o id da estrutura; `tecido` vai nos dados extras.
import { Document, Logger, NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import { normalsOf } from './geometria.mjs'

await MeshoptEncoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder })

/** Distância do fluxo em 16 bits: 1 no arquivo são 2,5 m. O palco usa o mesmo número. */
const FLOW_RANGE = 2.5

export async function writeModel(parts) {
  const document = new Document().setLogger(new Logger(Logger.Verbosity.ERROR))
  const buffer = document.createBuffer()
  const scene = document.createScene()
  const accessor = (type, array, normalized = false) =>
    document.createAccessor().setType(type).setArray(array).setNormalized(normalized).setBuffer(buffer)
  for (const { id, tissue, mesh, flow } of parts) {
    const primitive = document
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(mesh.positions)))
      .setAttribute('NORMAL', accessor('VEC3', normalsOf(mesh)))
      .setIndices(accessor('SCALAR', new Uint32Array(mesh.indices)))
    if (flow) {
      const steps = Uint16Array.from(flow, (v) => Math.min(65535, Math.max(0, Math.round((v / FLOW_RANGE) * 65535))))
      primitive.setAttribute('_FLUXO', accessor('SCALAR', steps, true))
    }
    scene.addChild(
      document
        .createNode(id)
        .setMesh(document.createMesh(id).addPrimitive(primitive))
        .setExtras({ tecido: tissue }),
    )
  }
  await document.transform(meshopt({ encoder: MeshoptEncoder, level: 'high' }))
  return Buffer.from(await io.writeBinary(document))
}
