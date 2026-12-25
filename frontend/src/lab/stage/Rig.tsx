import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { useThree } from '@react-three/fiber'
import { useCallback, useEffect, useImperativeHandle, useMemo, useRef } from 'react'
import { Box3, MathUtils, Vector3 } from 'three'
import type { Landmark } from '../../api/client'
import type { SideId } from '../address'
import { displayName } from '../anatomy'
import { lookOf } from '../look'
import { useLab, useLabPrefs } from '../store'
import { VIEWS, type ViewId } from '../systems'
import { planesOf } from './Anatomy'
import { offsetOf, type Piece } from './piece'
import type { Loaded } from './useModels'

export interface RigHandle {
  lookFrom: (view: ViewId) => void
  turn: (azimuth: number, polar?: number) => void
  zoom: (direction: 1 | -1) => void
  frame: () => void
}

/** Como na tomografia: a transversal se olha de baixo, com o lado direito do corpo à esquerda da tela. */
const SLICE_VIEW = { sagital: 'esquerda', coronal: 'anterior', transversal: 'inferior' } as const

const { ACTION } = CameraControlsImpl

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

/** De onde olhar um acidente. O traço do modelo às vezes aponta reto para cima; olhar do topo desorienta. */
function eyeOf(landmark: Landmark, side?: SideId): Vector3 {
  const { x = 0, y = 0, z = 0 } = landmark.view ?? {}
  const flat = new Vector3(side === 'ESQUERDO' ? -x : x, 0, z)
  if (flat.length() < 0.4) flat.z += (landmark.at?.z ?? 0) < -0.03 ? -1 : 1
  return flat
    .normalize()
    .setY(MathUtils.clamp(y, -0.5, 0.5))
    .normalize()
}

/** Câmera: vistas, enquadramento e o voo até o que foi escolhido. */
export function Rig({ loaded, ref }: { loaded: Loaded[]; ref: React.Ref<RigHandle> }) {
  const controls = useRef<CameraControls>(null)
  const { invalidate, gl } = useThree()
  const pieces = useMemo(() => loaded.flatMap((model) => model.pieces), [loaded])
  const { selected, side, landmark, areas, isolated, body, cut } = useLab()
  /** A pessoa já mexeu na câmera: modelo que chega depois não muda mais o enquadramento. */
  const moved = useRef(false)

  const boxOf = useCallback(
    (only: 'chosen' | 'visible') => {
      const state = useLab.getState()
      const box = new Box3()
      // Na fatia, o que conta é a face cortada, e não o corpo que ficou de fora.
      const slab = only === 'visible' && state.cut.slice ? planesOf(state.cut) : []
      for (const piece of pieces) {
        const look = lookOf(
          {
            id: piece.id,
            conceptId: piece.concept?.id,
            name: piece.concept ? displayName(piece.concept).text : '',
            side: piece.side,
            model: piece.model,
            tissue: piece.tissue,
            areas: piece.concept?.areas ?? [],
          },
          state,
        )
        if (!look || (only === 'chosen' && !look.chosen)) continue
        const own = tight(piece, state.explode)
        if (slab.every((plane) => own.intersectsPlane(plane))) box.union(own)
      }
      const [near, far] = slab
      for (const axis of ['x', 'y', 'z'] as const) {
        if (near?.normal[axis]) box.min[axis] = -near.constant
        if (far?.normal[axis]) box.max[axis] = far.constant
      }
      return box
    },
    [pieces],
  )

  const frame = useCallback(
    (animate = !still()) => {
      const state = useLab.getState()
      const chosen = pieces.find((piece) => piece.concept?.id === state.selected)?.concept
      const mark = chosen?.landmarks.find((l) => l.id === state.landmark && l.at)
      if (mark?.at) {
        const box = boxOf('chosen')
        const size = box.getSize(new Vector3())
        const at = new Vector3(state.side === 'ESQUERDO' ? -mark.at.x : mark.at.x, mark.at.y, mark.at.z)
        const distance = MathUtils.clamp(Math.max(size.y, size.z) * 1.4, 0.18, 0.7)
        const eye = eyeOf(mark, state.side).multiplyScalar(distance).add(at)
        void controls.current?.setLookAt(eye.x, eye.y, eye.z, at.x, at.y, at.z, animate)
        invalidate()
        return
      }
      const box = boxOf(state.selected ? 'chosen' : 'visible')
      if (box.isEmpty()) return
      const middle = box.getCenter(new Vector3())
      // Folga em volta: a vizinhança ajuda a pessoa a se localizar, menos quando ela pediu só a peça.
      const size = box.getSize(new Vector3())
      const largest = Math.max(size.x, size.y)
      const room =
        state.selected && !state.isolated ? Math.max(largest * 0.12, (0.2 - largest) / 2) : size.y * 0.03
      box.expandByScalar(room)
      if (state.selected) {
        const behind = middle.z < -0.045 && !/^(vessels|nerves|organs)--/.test(state.selected)
        void controls.current?.rotateTo(behind ? Math.PI : 0, Math.PI / 2, animate)
      }
      void controls.current?.fitToBox(box, animate)
      // Sem animação a câmera muda calada, e o palco só redesenha quando alguém pede.
      invalidate()
    },
    [pieces, boxOf, invalidate],
  )

  // Reenquadra quando muda o assunto, não ao ligar camada, mexer no corte ou esconder algo.
  const subject = [selected, side, landmark, areas.join('+'), isolated, body].join('|')
  const ready = !selected || pieces.some((piece) => piece.concept?.id === selected)
  const framed = useRef<string>(undefined)
  useEffect(() => {
    if (!pieces.length || !ready) return
    // Os modelos chegam um por vez: o primeiro enquadramento se ajeita até o último chegar.
    if (framed.current === subject) {
      if (!moved.current) frame(false)
      return
    }
    const first = framed.current === undefined
    const cleared = !selected && framed.current?.split('|')[0] !== ''
    framed.current = subject
    // Fechar a ficha não tira a pessoa do lugar em que ela estava olhando.
    if (cleared && !first) return
    frame(first ? false : undefined)
  }, [pieces.length, ready, subject, selected, frame])

  const turn = useCallback(
    (azimuth: number, polar = 0) => {
      moved.current = true
      void controls.current?.rotate(azimuth * MathUtils.DEG2RAD, polar * MathUtils.DEG2RAD, !still())
      invalidate()
    },
    [invalidate],
  )
  const zoom = useCallback(
    (direction: 1 | -1) => {
      moved.current = true
      const distance = controls.current?.distance ?? 1
      void controls.current?.dolly(direction * distance * 0.28, !still())
      invalidate()
    },
    [invalidate],
  )

  const lookFrom = useCallback(
    (id: ViewId) => {
      const view = VIEWS.find((v) => v.id === id)
      if (!view) return
      moved.current = true
      const now = controls.current?.azimuthAngle ?? 0
      const target = view.azimuth * MathUtils.DEG2RAD
      // Pelo caminho mais curto: sem isso, da esquerda para as costas a câmera daria a volta toda.
      const nearest = target + Math.round((now - target) / (2 * Math.PI)) * 2 * Math.PI
      void controls.current?.rotateTo(nearest, view.polar * MathUtils.DEG2RAD, !still())
      invalidate()
    },
    [invalidate],
  )

  // De frente, a fatia transversal é só um risco: a câmera vai para onde ela aparece inteira.
  const sliced = cut.on && cut.slice ? cut.axis : undefined
  const latestFrame = useRef(frame)
  latestFrame.current = frame
  useEffect(() => {
    if (!sliced) return
    lookFrom(SLICE_VIEW[sliced])
    if (!useLab.getState().selected) latestFrame.current()
  }, [sliced, lookFrom])

  useImperativeHandle(ref, () => ({ lookFrom, turn, zoom, frame: () => frame() }), [
    lookFrom,
    turn,
    zoom,
    frame,
  ])

  // Com a seta ligada, um dedo só aponta. Girar passa para dois dedos, junto com aproximar.
  const pointer = useLabPrefs((state) => state.pointer)
  useEffect(() => {
    if (!controls.current) return
    controls.current.touches.one = pointer ? ACTION.NONE : ACTION.TOUCH_ROTATE
    controls.current.touches.two = pointer ? ACTION.TOUCH_DOLLY_ROTATE : ACTION.TOUCH_DOLLY_TRUCK
  }, [pointer])

  // Duplo clique: gira em torno do ponto tocado.
  useEffect(() => {
    const canvas = gl.domElement
    const onDouble = () => {
      const { selected: chosen } = useLab.getState()
      const box = chosen ? boxOf('chosen') : undefined
      if (!box || box.isEmpty()) return
      const middle = box.getCenter(new Vector3())
      void controls.current?.setTarget(middle.x, middle.y, middle.z, !still())
      invalidate()
    }
    canvas.addEventListener('dblclick', onDouble)
    return () => canvas.removeEventListener('dblclick', onDouble)
  }, [gl, boxOf, invalidate])

  return (
    <CameraControls
      ref={controls}
      makeDefault
      minDistance={0.04}
      maxDistance={7}
      smoothTime={0.24}
      draggingSmoothTime={0.08}
      onChange={() => invalidate()}
      onControlStart={() => {
        moved.current = true
      }}
    />
  )
}

const corner = new Box3()
function tight(piece: Piece, explode: number): Box3 {
  const { geometry } = piece.mesh
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) return corner.makeEmpty()
  piece.mesh.position.copy(piece.home).add(offsetOf(piece, explode))
  piece.mesh.updateMatrixWorld()
  return corner.copy(box).applyMatrix4(piece.mesh.matrixWorld)
}
