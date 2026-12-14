import { CameraControls } from '@react-three/drei'
import { Canvas, useThree } from '@react-three/fiber'
import { useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { Box3, type Mesh, MeshStandardMaterial, type Object3D, Raycaster, Vector2, Vector3 } from 'three'
import type { Concept } from '../api/client'
import { type LayerId, type Look, lookOf, type View } from './anatomy'
import type { LayerScene } from './useScenes'

export type Angle = 'frente' | 'costas' | 'direita' | 'esquerda'

export interface StageHandle {
  lookFrom: (angle: Angle) => void
  zoom: (direction: 1 | -1) => void
  frame: () => void
}

interface StageProps {
  scenes: LayerScene[]
  concepts: Concept[]
  view: View
  onSelect: (conceptId: string | undefined) => void
  ref: React.Ref<StageHandle>
}

const AZIMUTH: Record<Angle, number> = {
  frente: 0,
  costas: Math.PI,
  esquerda: Math.PI / 2,
  direita: -Math.PI / 2,
}
const LAYER_COLOR: Record<LayerId, string> = { skeleton: '#e9dcc3', muscles: '#b4544f', joints: '#a9c3cf' }
const DRAG_TOLERANCE_PX = 6

const layerMaterials = Object.fromEntries(
  Object.entries(LAYER_COLOR).map(([layer, color]) => [
    layer,
    new MeshStandardMaterial({ color, roughness: 0.72 }),
  ]),
) as Record<LayerId, MeshStandardMaterial>
const selectedMaterial = new MeshStandardMaterial({
  color: '#ef4f8b',
  roughness: 0.55,
  emissive: '#5c0f30',
  emissiveIntensity: 0.35,
})
// depthWrite desligado: estrutura em contexto nunca tapa a escolhida.
const ghostMaterial = new MeshStandardMaterial({
  color: '#cfc3dd',
  transparent: true,
  opacity: 0.13,
  depthWrite: false,
})

const materialFor = (look: Look, layer: LayerId) =>
  look === 'selected' ? selectedMaterial : look === 'ghost' ? ghostMaterial : layerMaterials[layer]

// O carregador troca espaços e pontos do nome do nó e guarda o original em userData.name.
const nodeName = (object: Object3D): string => object.userData.name ?? object.name

// O modelo traz o traço que liga cada rótulo ao osso ("Anatomical neck of humerus-line"). Não é anatomia.
const isLabelLine = (object: Object3D) => /-lin|labels/i.test(nodeName(object))

function meshesByNode(scene: Object3D): Map<string, Mesh[]> {
  const found = new Map<string, Mesh[]>()
  scene.traverse((object) => {
    if (!(object as Mesh).isMesh || isLabelLine(object)) return
    for (let node: Object3D | null = object; node; node = node.parent) {
      const name = nodeName(node)
      if (name) found.set(name, [...(found.get(name) ?? []), object as Mesh])
    }
  })
  return found
}

function Body({ scenes, concepts, view, onSelect, ref }: StageProps) {
  const { gl, camera, invalidate } = useThree()
  const controls = useRef<CameraControls>(null)

  // Para cada conceito, as malhas dele nos modelos já carregados.
  const parts = useMemo(() => {
    const nodes = new Map(scenes.map(({ layer, scene }) => [layer as string, meshesByNode(scene)]))
    return concepts.flatMap((concept) => {
      const meshes = concept.structures.flatMap((s) => nodes.get(s.modelId)?.get(s.nodeName) ?? [])
      return meshes.length ? [{ concept, layer: concept.structures[0]?.modelId as LayerId, meshes }] : []
    })
  }, [scenes, concepts])

  const owner = useMemo(
    () => new Map(parts.flatMap((part) => part.meshes.map((mesh) => [mesh, part.concept.id]))),
    [parts],
  )

  useEffect(() => {
    for (const { scene } of scenes) {
      scene.traverse((object) => {
        if ((object as Mesh).isMesh && !owner.has(object as Mesh)) object.visible = false
      })
    }
    for (const { concept, layer, meshes } of parts) {
      const look = lookOf(concept, view)
      for (const mesh of meshes) {
        mesh.visible = look !== 'hidden'
        if (mesh.visible) mesh.material = materialFor(look, layer)
      }
    }
    invalidate()
  }, [scenes, parts, owner, view, invalidate])

  const body = useMemo(() => {
    const box = new Box3()
    for (const { meshes } of parts) for (const mesh of meshes) box.expandByObject(mesh)
    return { depth: box.getSize(new Vector3()).z, middle: box.getCenter(new Vector3()).z }
  }, [parts])

  const frame = useMemo(
    () => (animate: boolean) => {
      const box = new Box3()
      const target = parts.filter(({ concept }) => {
        const look = lookOf(concept, view)
        return view.selected ? look === 'selected' : look === 'full'
      })
      for (const { meshes } of target) for (const mesh of meshes) box.expandByObject(mesh)
      if (box.isEmpty()) return
      // Glúteo e escápula se veem por trás: a câmera vai para o lado em que a estrutura está.
      const behind = view.selected && box.getCenter(new Vector3()).z < body.middle - body.depth * 0.12
      void controls.current?.rotateTo(AZIMUTH[behind ? 'costas' : 'frente'], Math.PI / 2, animate)
      // Estrutura pequena precisa de vizinhança em volta para o aluno se localizar.
      if (view.selected && !view.isolated) box.expandByScalar(0.06)
      const pad = { paddingTop: 0.04, paddingBottom: 0.04, paddingLeft: 0.04, paddingRight: 0.04 }
      void controls.current?.fitToBox(box, animate, pad)
    },
    [parts, view, body],
  )

  // Reenquadra ao trocar de região ou de estrutura, não ao ligar camada ou ocultar algo.
  const subject = `${view.region ?? ''}|${view.selected ?? ''}|${view.isolated}`
  const framed = useRef<string>(undefined)
  useEffect(() => {
    if (framed.current === subject) return
    const still = framed.current === undefined || matchMedia('(prefers-reduced-motion: reduce)').matches
    frame(!still)
    framed.current = subject
  }, [subject, frame])

  useImperativeHandle(ref, () => ({
    lookFrom: (angle) => void controls.current?.rotateTo(AZIMUTH[angle], Math.PI / 2, true),
    zoom: (direction) => {
      const distance = controls.current?.distance ?? 1
      void controls.current?.dolly(direction * distance * 0.3, true)
    },
    frame: () => frame(true),
  }))

  useEffect(() => {
    const canvas = gl.domElement
    const raycaster = new Raycaster()
    let down = { x: 0, y: 0 }
    const onDown = (event: PointerEvent) => {
      down = { x: event.clientX, y: event.clientY }
    }
    const onUp = (event: PointerEvent) => {
      if (Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG_TOLERANCE_PX) return
      const bounds = canvas.getBoundingClientRect()
      const pointer = new Vector2(
        ((event.clientX - bounds.left) / bounds.width) * 2 - 1,
        1 - ((event.clientY - bounds.top) / bounds.height) * 2,
      )
      raycaster.setFromCamera(pointer, camera)
      const visible = [...owner.keys()].filter((mesh) => mesh.visible)
      const hit = raycaster.intersectObjects(visible, false)[0]
      onSelect(hit && owner.get(hit.object as Mesh))
    }
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointerup', onUp)
    return () => {
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointerup', onUp)
    }
  }, [gl, camera, owner, onSelect])

  return (
    <>
      {scenes.map(({ layer, scene }) => (
        <primitive key={layer} object={scene} />
      ))}
      <CameraControls ref={controls} minDistance={0.04} maxDistance={6} smoothTime={0.22} makeDefault />
    </>
  )
}

/** Palco 3D. Só decora: tudo que ele faz também existe na lista ao lado, em texto e por teclado. */
export default function Stage(props: StageProps) {
  return (
    <Canvas
      frameloop="demand"
      dpr={[1, 2]}
      camera={{ fov: 28, near: 0.01, far: 20, position: [0, 1, 4] }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-hidden="true"
    >
      <hemisphereLight args={['#ffffff', '#5b4a72', 1.5]} />
      <directionalLight position={[2, 3, 4]} intensity={2} />
      <directionalLight position={[-3, 1, -3]} intensity={1.1} color="#bfe3f5" />
      <Body {...props} />
    </Canvas>
  )
}
