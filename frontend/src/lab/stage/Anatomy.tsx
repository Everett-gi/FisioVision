import { useFrame, useThree } from '@react-three/fiber'
import { useCallback, useEffect, useMemo, useRef } from 'react'
import {
  type Camera,
  GreaterDepth,
  Mesh,
  MeshBasicMaterial,
  NotEqualStencilFunc,
  Plane,
  Raycaster,
  ReplaceStencilOp,
  Vector2,
  Vector3,
} from 'three'
import type { SideId } from '../address'
import { displayName } from '../anatomy'
import type { AttachmentKind } from '../attachments'
import { type Look, lookOf, type PieceFacts } from '../look'
import { type Cut, type LabState, useLab, useLabPrefs } from '../store'
import { addFibers, offsetOf, type Piece, readyToTouch } from './piece'
import { materialFor, shared } from './tissues'
import type { Loaded } from './useModels'

interface Props {
  loaded: Loaded[]
  detailed: boolean
  /** Origem ou inserção de cada área pintada, quando a ficha do músculo diz. */
  kinds: ReadonlyMap<string, AttachmentKind>
  /** Áreas pintadas da estrutura escolhida; sem escolhida, todas. */
  patches?: ReadonlySet<string>
  /** `arrow`: quem aponta é o dedo no modo seta, e não o mouse. */
  onHover: (piece: Piece | undefined, x: number, y: number, arrow: boolean) => void
}

const factsOf = (piece: Piece): PieceFacts => ({
  id: piece.id,
  conceptId: piece.concept?.id,
  name: piece.concept ? displayName(piece.concept).text : '',
  side: piece.side,
  model: piece.model,
  tissue: piece.tissue,
  areas: piece.concept?.areas ?? [],
})

/** Extensão do corpo em cada eixo: o corte anda dentro dela. */
const REACH = { sagital: [-0.36, 0.36], coronal: [-0.16, 0.16], transversal: [0, 1.75] } as const
const NORMAL = {
  sagital: new Vector3(1, 0, 0),
  coronal: new Vector3(0, 0, 1),
  transversal: new Vector3(0, 1, 0),
}
const SLICE_HALF = 0.004

export function planesOf(cut: Cut): Plane[] {
  if (!cut.on) return []
  const [from, to] = REACH[cut.axis]
  const at = from + ((cut.position + 1) / 2) * (to - from)
  const normal = NORMAL[cut.axis]
  if (cut.slice) {
    return [
      new Plane(normal.clone(), -(at - SLICE_HALF)),
      new Plane(normal.clone().negate(), at + SLICE_HALF),
    ]
  }
  return cut.flipped ? [new Plane(normal.clone().negate(), at)] : [new Plane(normal.clone(), -at)]
}

/** Fatia preenchida: um plano só, virado para quem olha. O material some com o que fica para lá dele. */
function sliceToward(cut: Cut, eye: Vector3): Plane[] {
  const [from, to] = REACH[cut.axis]
  const at = from + ((cut.position + 1) / 2) * (to - from)
  const normal = NORMAL[cut.axis]
  return eye.dot(normal) > at ? [new Plane(normal.clone().negate(), at)] : [new Plane(normal.clone(), -at)]
}

/** Contorno da escolhida que aparece mesmo com outra peça na frente. */
const behindMaterial = new MeshBasicMaterial({
  color: '#ff9466',
  transparent: true,
  opacity: 0.38,
  depthWrite: false,
  depthFunc: GreaterDepth,
  stencilWrite: true,
  stencilRef: 1,
  stencilFunc: NotEqualStencilFunc,
  // Marca o que pintou: a frente e o fundo da mesma peça não somam cor.
  stencilZPass: ReplaceStencilOp,
})

const DRAG_PX = 6
/** A seta fica acima do dedo, que senão esconderia o que ela aponta. Perto do pé do palco, encosta nele. */
const LIFT_PX = 56

/** Um ponto da tela, com o jeito de apontar: o dedo é mais grosso que a seta. */
interface Spot {
  clientX: number
  clientY: number
  pointerType: string
}
const TUBES = new Set(['nervo', 'arteria', 'veia', 'porta', 'linfa', 'arteria-pulmonar', 'veia-pulmonar'])

export function Anatomy({ loaded, detailed, kinds, patches, onHover }: Props) {
  const { gl, camera, invalidate, scene } = useThree()
  const state = useLab()
  const hovered = useRef<Piece>(undefined)
  const looks = useRef(new Map<Piece, Look>())
  const pieces = useMemo(() => loaded.flatMap((model) => model.pieces), [loaded])
  const facts = useMemo(() => new Map(pieces.map((piece) => [piece, factsOf(piece)])), [pieces])
  const flat = state.cut.on && state.cut.slice && state.cut.filled
  const capped = state.cut.on && state.cut.filled && (flat ? 'fatia' : 'corte')
  // Uma lista só, trocada por dentro: o toque e o desenho leem a mesma, e a fatia muda de lado com a câmera.
  const planes = useMemo<Plane[]>(() => [], [])
  const updatePlanes = useCallback(() => {
    planes.splice(0, planes.length, ...(flat ? sliceToward(state.cut, camera.position) : planesOf(state.cut)))
  }, [planes, flat, state.cut, camera])

  const paint = useMemo(
    () => (piece: Piece) => {
      const look = looks.current.get(piece)
      if (!look) return
      const kind = kinds.get(piece.id)
      piece.mesh.material = materialFor({
        tissue: piece.model === 'fixacoes' && kind ? `fixacao-${kind}` : piece.tissue,
        hue: piece.hue,
        mood: look.chosen ? 'chosen' : piece === hovered.current ? 'hovered' : 'normal',
        opacity: look.opacity,
        detailed,
        flowing: look.flowing,
        capped,
      })
    },
    [detailed, kinds, capped],
  )

  // Aparência de cada peça. São milhares, mas trocar material e visibilidade é barato.
  useEffect(() => {
    looks.current.clear()
    for (const piece of pieces) {
      let look = lookOf(facts.get(piece) as PieceFacts, state)
      if (piece.model === 'fixacoes' && patches && !patches.has(piece.id)) look = null
      piece.mesh.visible = look !== null
      if (!look) continue
      looks.current.set(piece, look)
      // A escolhida vem depois das outras sólidas: só assim se sabe o que ficou na frente dela.
      piece.mesh.renderOrder = look.chosen ? 1 : 0
      piece.mesh.position.copy(piece.home).add(offsetOf(piece, state.explode))
      piece.mesh.updateMatrixWorld()
      if (detailed) addFibers(piece.mesh)
      paint(piece)
    }
    invalidate()
  }, [pieces, facts, state, patches, detailed, paint, invalidate])

  useEffect(() => {
    updatePlanes()
    gl.clippingPlanes = planes
    invalidate()
  }, [gl, planes, updatePlanes, invalidate])
  useFrame(() => {
    if (flat) updatePlanes()
  })

  const chosen = useMemo(
    () => pieces.filter((piece) => piece.concept && lookOf(facts.get(piece) as PieceFacts, state)?.chosen),
    [pieces, facts, state],
  )

  const flowing = Boolean(state.extras.sangue || state.extras.impulsos)
  useFrame((_, delta) => {
    if (!flowing || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    shared.time.value += Math.min(delta, 0.1)
    invalidate()
  })

  useEffect(() => {
    const canvas = gl.domElement
    const visible = () => [...looks.current.keys()]
    const fingers = new Set<number>()
    let down = { x: 0, y: 0, moved: false }
    let pending = 0
    let aiming = false

    /** O dedo como seta: passa por cima e mostra o nome, como o mouse. */
    const pointing = (event: PointerEvent) => event.pointerType === 'touch' && useLabPrefs.getState().pointer
    const above = (event: PointerEvent): Spot => {
      const foot = canvas.getBoundingClientRect().bottom
      const lift = Math.min(LIFT_PX, Math.max(foot - event.clientY, 0))
      return { clientX: event.clientX, clientY: event.clientY - lift, pointerType: 'seta' }
    }

    const setHover = (piece: Piece | undefined, event: Spot, arrow = false) => {
      aiming = arrow
      const before = hovered.current
      hovered.current = piece
      if (before !== piece) {
        if (before) paint(before)
        if (piece) paint(piece)
        invalidate()
      }
      canvas.style.cursor = piece ? 'pointer' : ''
      const bounds = canvas.getBoundingClientRect()
      onHover(piece, event.clientX - bounds.left, event.clientY - bounds.top, arrow)
    }
    const onDown = (event: PointerEvent) => {
      if (event.pointerType === 'touch') fingers.add(event.pointerId)
      // O segundo dedo vai girar ou aproximar: a seta apontaria para outro lugar.
      if (fingers.size > 1) {
        cancelAnimationFrame(pending)
        setHover(undefined, event)
      }
      down = { x: event.clientX, y: event.clientY, moved: false }
    }
    const onMove = (event: PointerEvent) => {
      if (event.buttons) {
        down.moved ||= Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG_PX
        if (pointing(event)) {
          if (!down.moved || fingers.size !== 1) return
          const spot = above(event)
          cancelAnimationFrame(pending)
          pending = requestAnimationFrame(() =>
            setHover(pick(spot, canvas, camera, visible(), looks.current, planes, flat), spot, true),
          )
          return
        }
        if (down.moved) setHover(undefined, event)
        return
      }
      if (event.pointerType === 'touch') return
      cancelAnimationFrame(pending)
      pending = requestAnimationFrame(() =>
        setHover(pick(event, canvas, camera, visible(), looks.current, planes, flat), event),
      )
    }
    const onUp = (event: PointerEvent) => {
      fingers.delete(event.pointerId)
      // Quem passou a seta só queria ler o nome: a escolha é de quem dá um toque curto.
      if (pointing(event) && down.moved) return
      if (event.button !== 0 || Math.hypot(event.clientX - down.x, event.clientY - down.y) > DRAG_PX) return
      if (event.target !== canvas) return
      const piece = pick(event, canvas, camera, visible(), looks.current, planes, flat)
      const { select } = useLab.getState()
      if (!piece?.concept) return select(undefined)
      select(piece.concept.id, piece.side === 'MEDIANO' ? undefined : (piece.side as SideId))
    }
    const onLeave = (event: PointerEvent) => {
      fingers.delete(event.pointerId)
      // O dedo sai da tela a cada gesto. A seta fica onde parou, para dar tempo de ler.
      if (pointing(event) && down.moved) return
      cancelAnimationFrame(pending)
      setHover(undefined, event)
    }
    const letGo = () => {
      if (aiming) setHover(undefined, { clientX: 0, clientY: 0, pointerType: 'seta' })
    }
    const unfollow = [
      useLabPrefs.subscribe(letGo),
      // Escolheu, fechou a ficha ou mudou a camada: o que estava embaixo da seta pode não estar mais.
      useLab.subscribe(letGo),
    ]
    canvas.addEventListener('pointerdown', onDown)
    canvas.addEventListener('pointermove', onMove)
    canvas.addEventListener('pointerup', onUp)
    canvas.addEventListener('pointerleave', onLeave)
    canvas.addEventListener('pointercancel', onLeave)
    return () => {
      for (const stop of unfollow) stop()
      cancelAnimationFrame(pending)
      canvas.removeEventListener('pointerdown', onDown)
      canvas.removeEventListener('pointermove', onMove)
      canvas.removeEventListener('pointerup', onUp)
      canvas.removeEventListener('pointerleave', onLeave)
      canvas.removeEventListener('pointercancel', onLeave)
    }
  }, [gl, camera, planes, flat, paint, onHover, invalidate])

  useEffect(() => {
    const meshes = pieces.map((piece) => piece.mesh)
    if (meshes.length) scene.add(...meshes)
    invalidate()
    return () => {
      if (meshes.length) scene.remove(...meshes)
    }
  }, [scene, pieces, invalidate])

  // Na fatia nada fica atrás de nada.
  if (flat) return null
  return chosen.map((piece) => <Behind key={piece.id} piece={piece} explode={state.explode} />)
}

function Behind({ piece, explode }: { piece: Piece; explode: number }) {
  const mesh = useMemo(() => {
    const copy = new Mesh(piece.mesh.geometry, behindMaterial)
    copy.renderOrder = 5
    copy.raycast = () => {}
    copy.quaternion.copy(piece.mesh.quaternion)
    copy.scale.copy(piece.mesh.scale)
    return copy
  }, [piece])
  mesh.position.copy(piece.home).add(offsetOf(piece, explode))
  return <primitive object={mesh} />
}

/** A peça embaixo do ponteiro. Nervo e vaso são finos: valem também um pouquinho para os lados. */
function pick(
  event: Spot,
  canvas: HTMLCanvasElement,
  camera: Camera,
  pieces: Piece[],
  looks: ReadonlyMap<Piece, Look>,
  planes: Plane[],
  flat: boolean,
): Piece | undefined {
  const bounds = canvas.getBoundingClientRect()
  const spread = event.pointerType === 'touch' ? 9 : 4
  const hitAt = (dx: number, dy: number, only?: (piece: Piece) => boolean) => {
    const raycaster = new Raycaster()
    raycaster.setFromCamera(
      new Vector2(
        ((event.clientX + dx - bounds.left) / bounds.width) * 2 - 1,
        1 - ((event.clientY + dy - bounds.top) / bounds.height) * 2,
      ),
      camera,
    )
    let best: { piece: Piece; distance: number; faint: boolean; outside: boolean } | undefined
    for (const piece of pieces) {
      if (only && !only(piece)) continue
      const faint = (looks.get(piece)?.opacity ?? 1) < 0.5
      if (best && !best.faint && faint) continue
      const { boundingSphere } = piece.mesh.geometry
      if (!boundingSphere) continue
      if (!raycaster.ray.intersectsSphere(boundingSphere.clone().applyMatrix4(piece.mesh.matrixWorld)))
        continue
      readyToTouch(piece.mesh.geometry)
      const hit = raycaster
        .intersectObject(piece.mesh, false)
        .find(({ point }) => planes.every((plane) => plane.distanceToPoint(point) >= 0))
      if (hit && (!best || hit.distance < best.distance || (best.faint && !faint)))
        best = {
          piece,
          distance: hit.distance,
          faint,
          outside:
            hit.face != null &&
            hit.face.normal.clone().transformDirection(piece.mesh.matrixWorld).dot(raycaster.ray.direction) <
              0,
        }
    }
    // Na fatia, o lado de fora de uma peça está pintado de fundo: ali não há o que tocar.
    return flat && best?.outside ? undefined : best
  }
  const straight = hitAt(0, 0)
  if (straight && TUBES.has(straight.piece.tissue)) return straight.piece
  for (const [dx, dy] of [
    [spread, 0],
    [-spread, 0],
    [0, spread],
    [0, -spread],
  ] as const) {
    const near = hitAt(dx, dy, (piece) => TUBES.has(piece.tissue))
    if (near && (!straight || straight.faint || near.distance < straight.distance + 0.002)) return near.piece
  }
  return straight?.piece
}

/** Para a lista do corte: quais estruturas visíveis o plano atravessa. */
export function crossedBy(planes: Plane[], pieces: Iterable<Piece>, state: LabState): Piece[] {
  const [plane] = planes
  if (!plane) return []
  const point = new Vector3()
  return [...pieces].filter((piece) => {
    if (!piece.concept || !lookOf(factsOf(piece), state)) return false
    if (Math.abs(plane.distanceToPoint(piece.center)) > piece.radius) return false
    const position = piece.mesh.geometry.attributes.position
    if (!position) return false
    let before = false
    let after = false
    const step = Math.max(1, Math.floor(position.count / 400))
    for (let i = 0; i < position.count && !(before && after); i += step) {
      point.fromBufferAttribute(position as never, i).applyMatrix4(piece.mesh.matrixWorld)
      if (plane.distanceToPoint(point) > 0) after = true
      else before = true
    }
    return before && after
  })
}
