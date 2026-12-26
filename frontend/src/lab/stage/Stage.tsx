import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { EffectComposer, N8AO } from '@react-three/postprocessing'
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import {
  CanvasTexture,
  type DirectionalLight,
  NoToneMapping,
  PMREMGenerator,
  Raycaster,
  SRGBColorSpace,
  Vector3,
} from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import type { SideId } from '../address'
import { displayName } from '../anatomy'
import type { AttachmentKind } from '../attachments'
import { useLab, useLabPrefs } from '../store'
import { systemName, systemOf } from '../systems'
import { Anatomy } from './Anatomy'
import { drawsWithoutCard } from './light'
import { layOut, type Mark, type Rect } from './marks'
import { offsetOf, type Piece, readyToTouch } from './piece'
import { Rig, type RigHandle } from './Rig'
import css from './Stage.module.css'
import { shared } from './tissues'
import type { Loaded } from './useModels'

export interface StageHandle extends RigHandle {
  /** Foto do que está na tela, sem os botões. */
  photo: () => Promise<Blob | null>
}

interface StageProps {
  loaded: Loaded[]
  marks: Mark[]
  kinds: ReadonlyMap<string, AttachmentKind>
  patches?: ReadonlySet<string>
  /** Relevo, brilho e sombra de contato. */
  detailed: boolean
  /** Nitidez máxima e sombra em tela cheia. */
  fine: boolean
  dark: boolean
  onMark: (mark: Mark) => void
  /** O primeiro quadro já está na tela. */
  onDrawn: () => void
  /** A seta do dedo apontou para algum lugar. */
  onAim: () => void
  compass: React.RefObject<HTMLElement | null>
  ref: React.Ref<StageHandle>
}

const PAPER = { light: ['#f8f4ea', '#e6dcc6'], dark: ['#322e27', '#1a1814'] } as const

/** Fundo de papel, claro no meio. Fica dentro da cena para sair também na foto. */
function Paper({ dark }: { dark: boolean }) {
  const { scene, invalidate } = useThree()
  useEffect(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 256
    const pen = canvas.getContext('2d')
    if (!pen) return
    const [middle, edge] = PAPER[dark ? 'dark' : 'light']
    const glow = pen.createRadialGradient(128, 112, 10, 128, 128, 190)
    glow.addColorStop(0, middle)
    glow.addColorStop(1, edge)
    pen.fillStyle = glow
    pen.fillRect(0, 0, 256, 256)
    const texture = new CanvasTexture(canvas)
    texture.colorSpace = SRGBColorSpace
    scene.background = texture
    shared.paper.value = texture
    invalidate()
    return () => texture.dispose()
  }, [scene, dark, invalidate])
  useFrame(({ gl }) => void gl.getDrawingBufferSize(shared.size.value))
  return null
}

/** Luz de estúdio que acompanha a câmera: qualquer lado que se olhe está iluminado. */
function Lights({ detailed }: { detailed: boolean }) {
  const { gl, scene, camera, invalidate } = useThree()
  const key = useRef<DirectionalLight>(null)
  const rim = useRef<DirectionalLight>(null)
  // Montar a sala que ilumina as peças congela a página por segundos quando não há placa de vídeo.
  // Sem ela, a luz do céu mais forte deixa a mesma claridade.
  const room = useMemo(() => detailed || !drawsWithoutCard(gl.getContext()), [gl, detailed])
  useEffect(() => {
    if (!room) return
    const generator = new PMREMGenerator(gl)
    const { texture } = generator.fromScene(new RoomEnvironment(), 0.04)
    scene.environment = texture
    scene.environmentIntensity = detailed ? 0.34 : 0.26
    invalidate()
    return () => {
      scene.environment = null
      texture.dispose()
      generator.dispose()
    }
  }, [gl, scene, room, detailed, invalidate])
  useFrame(() => {
    const place = (light: DirectionalLight | null, x: number, y: number, z: number) =>
      light?.position.set(x, y, z).applyQuaternion(camera.quaternion)
    place(key.current, -0.9, 1.3, 2)
    place(rim.current, 1.6, 0.4, -1.2)
  })
  return (
    <>
      <hemisphereLight args={['#ffffff', '#8d8272', room ? 0.62 : 2.2]} />
      <directionalLight ref={key} intensity={1.7} color="#fffaf2" />
      <directionalLight ref={rim} intensity={0.5} color="#e8f0ff" />
    </>
  )
}

const COMPASS: [string, Vector3][] = [
  ['Sup', new Vector3(0, 1, 0)],
  ['Inf', new Vector3(0, -1, 0)],
  ['D', new Vector3(-1, 0, 0)],
  ['E', new Vector3(1, 0, 0)],
  ['Ant', new Vector3(0, 0, 1)],
  ['Post', new Vector3(0, 0, -1)],
]
const COMPASS_RADIUS = 33

function viewName(eye: Vector3): string {
  if (eye.y > 0.8) return 'Superior'
  if (eye.y < -0.8) return 'Inferior'
  const front = eye.z > 0.35 ? 'Anterior' : eye.z < -0.35 ? 'Posterior' : ''
  const side = eye.x < -0.35 ? 'direita' : eye.x > 0.35 ? 'esquerda' : ''
  if (front && side) return `${front} ${side}`
  return front || `Lateral ${side}`
}

interface TrackerProps {
  loaded: Loaded[]
  marks: Mark[]
  layer: React.RefObject<HTMLDivElement | null>
  compass: React.RefObject<HTMLElement | null>
  onDrawn: () => void
}

/** Botões e avisos por cima do palco. Quem os marca é a página do laboratório. */
const overStage = (layer: HTMLElement | null) => [
  ...(layer?.closest('section')?.querySelectorAll('[data-over-stage]') ?? []),
]

function coveredIn(layer: HTMLElement): Rect[] {
  const stage = layer.getBoundingClientRect()
  return overStage(layer)
    .map((element) => element.getBoundingClientRect())
    .filter((box) => box.width > 0)
    .map((box) => [
      box.left - stage.left,
      box.top - stage.top,
      box.right - stage.left,
      box.bottom - stage.top,
    ])
}

/** Leva pontos do corpo para a tela a cada quadro: nomes dos acidentes e bússola. Mexe direto no DOM, sem React. */
function Tracker({ loaded, marks, layer, compass, onDrawn }: TrackerProps) {
  const { camera, size, invalidate } = useThree()
  const { selected, side, explode, landmark } = useLab()
  const chosen = useMemo(
    () => loaded.flatMap((m) => m.pieces).filter((p) => p.concept?.id === selected),
    [loaded, selected],
  )
  // Sem lista: os nomes, o escolhido ou os botões por cima do palco podem ter mudado, e o quadro acerta os lugares.
  useEffect(() => {
    invalidate()
    const watch = new ResizeObserver(() => invalidate())
    for (const element of overStage(layer.current)) watch.observe(element)
    return () => watch.disconnect()
  })
  const drawn = useRef(false)

  useFrame(() => {
    if (!drawn.current) {
      drawn.current = true
      // Isto roda antes de desenhar. No quadro seguinte, o primeiro já está pronto.
      requestAnimationFrame(onDrawn)
    }
    const eye = camera.getWorldDirection(new Vector3()).negate()
    for (const [name, axis] of COMPASS) {
      const label = compass.current?.querySelector<HTMLElement>(`[data-axis="${name}"]`)
      if (!label) continue
      const seen = axis.clone().applyQuaternion(camera.quaternion.clone().invert())
      label.style.transform = `translate(-50%, -50%) translate(${seen.x * COMPASS_RADIUS}px, ${-seen.y * COMPASS_RADIUS}px)`
      label.style.opacity = String(Math.max(0, Math.min(1, (Math.hypot(seen.x, seen.y) - 0.25) * 2.2)))
    }
    const view = compass.current?.querySelector('[data-view]')
    const words = viewName(eye)
    if (view && view.textContent !== words) view.textContent = words

    if (!layer.current) return
    const own = chosen.filter((p) => !side || p.side === side || p.side === 'MEDIANO')
    const home = own.find((p) => p.side !== 'ESQUERDO') ?? own[0]
    const shift = home ? offsetOf(home, explode) : new Vector3()
    const raycaster = new Raycaster()
    const points = marks.map((mark) => {
      const world = new Vector3(...mark.at).add(shift)
      const spot = world.clone().project(camera)
      let shown = spot.z < 1 && Math.abs(spot.x) < 1.05 && Math.abs(spot.y) < 1.05
      // Do outro lado do osso não se mostra: a pessoa acharia que o ponto é na frente.
      if (shown && mark.view && eye.dot(new Vector3(...mark.view)) < -0.25) shown = false
      if (shown && mark.kind === 'acidente') {
        const distance = camera.position.distanceTo(world)
        raycaster.set(camera.position, world.clone().sub(camera.position).normalize())
        raycaster.far = distance - 0.004
        shown = !own.some((piece) => {
          readyToTouch(piece.mesh.geometry)
          return raycaster.intersectObject(piece.mesh, false).length > 0
        })
      }
      return {
        x: ((spot.x + 1) / 2) * size.width,
        y: ((1 - spot.y) / 2) * size.height,
        text: mark.text,
        first: mark.landmark !== undefined && mark.landmark === landmark,
        shown,
      }
    })
    const visible = points.filter((p) => p.shown || p.first)
    const middle = visible.reduce((sum, p) => sum + p.x, 0) / (visible.length || 1)
    const placed = visible.length ? layOut(visible, middle, size, coveredIn(layer.current)) : []
    let next = 0
    points.forEach((point, i) => {
      const element = layer.current?.children[i] as HTMLElement | undefined
      if (!element) return
      const spot = point.shown || point.first ? placed[next++] : undefined
      element.hidden = !spot
      if (!spot) return
      element.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px)`
      element.style.setProperty('--shift', `${spot.shift}px`)
      element.dataset.left = String(spot.left)
      element.dataset.named = String(spot.named)
    })
  })
  return null
}

const PHOTO_CREDIT = 'fisionation · modelos 3D: Z-Anatomy, Anatomed e BodyParts3D, CC BY-SA 4.0'

/** Foto com o dobro da nitidez da tela e o crédito dos modelos, que a licença pede para acompanhar a imagem. */
function Photographer({ ref }: { ref: React.Ref<{ photo: () => Promise<Blob | null> }> }) {
  const { gl, scene, camera, invalidate } = useThree()
  useImperativeHandle(ref, () => ({
    photo: () => {
      const usual = gl.getPixelRatio()
      gl.setPixelRatio(Math.min(usual * 2, 3))
      gl.getDrawingBufferSize(shared.size.value)
      gl.render(scene, camera)
      // Copia no mesmo instante: o quadro some da memória da placa logo depois.
      const { width, height } = gl.domElement
      const canvas = document.createElement('canvas')
      canvas.width = width
      canvas.height = height
      const pen = canvas.getContext('2d')
      pen?.drawImage(gl.domElement, 0, 0)
      gl.setPixelRatio(usual)
      invalidate()
      if (!pen) return Promise.resolve(null)
      const size = Math.max(12, Math.round(width / 85))
      pen.font = `${size}px "Source Sans 3 Variable", sans-serif`
      pen.fillStyle = 'rgb(110 98 82)'
      pen.fillText(PHOTO_CREDIT, size, height - size)
      return new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'))
    },
  }))
  return null
}

/** Em pontos da tela: folga entre o nome e quem aponta, largura da seta e margem do palco. */
const TIP_GAP = 14
const ARROW_WIDTH = 24
const EDGE = 8

/** Palco 3D. Só decora: tudo que ele faz também existe nos painéis, em texto e por teclado. */
export default function Stage({
  loaded,
  marks,
  kinds,
  patches,
  detailed,
  fine,
  dark,
  onMark,
  onDrawn,
  onAim,
  compass,
  ref,
}: StageProps) {
  const layer = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLButtonElement>(null)
  const arrow = useRef<SVGSVGElement>(null)
  const rig = useRef<RigHandle>(null)
  const camera = useRef<{ photo: () => Promise<Blob | null> }>(null)
  const names = useLab((state) => state.names)
  const landmark = useLab((state) => state.landmark)
  const pointer = useLabPrefs((state) => state.pointer)
  const [under, setUnder] = useState<Piece>()
  const [aiming, setAiming] = useState(false)

  useImperativeHandle(ref, () => ({
    lookFrom: (view) => rig.current?.lookFrom(view),
    turn: (azimuth, polar) => rig.current?.turn(azimuth, polar),
    zoom: (direction) => rig.current?.zoom(direction),
    frame: () => rig.current?.frame(),
    photo: () => camera.current?.photo() ?? Promise.resolve(null),
  }))

  const spot = useRef({ x: 0, y: 0, byFinger: false })
  /** O nome fica junto de quem aponta e nunca sai do palco. Com o dedo, vai acima da seta, onde a mão não cobre. */
  const placeTip = useCallback(() => {
    const element = tip.current
    const area = element?.parentElement
    if (!element || !area) return
    const { x, y, byFinger } = spot.current
    const { offsetWidth: width, offsetHeight: height } = element
    const { clientWidth, clientHeight } = area
    const beside = (gap: number) => (x + gap + width > clientWidth - EDGE ? x - TIP_GAP - width : x + gap)
    const roomAbove = y - TIP_GAP - height >= EDGE
    const left = byFinger ? (roomAbove ? x - width / 2 : beside(ARROW_WIDTH + TIP_GAP)) : beside(TIP_GAP)
    const below = y + TIP_GAP + height <= clientHeight - EDGE && !byFinger
    const top = below ? y + TIP_GAP : y - TIP_GAP - height
    const within = (value: number, size: number, room: number) =>
      Math.max(EDGE, Math.min(value, room - size - EDGE))
    element.style.transform = `translate(${within(left, width, clientWidth)}px, ${within(top, height, clientHeight)}px)`
  }, [])
  const onHover = useCallback(
    (piece: Piece | undefined, x: number, y: number, byFinger: boolean) => {
      spot.current = { x, y, byFinger }
      setUnder(piece)
      setAiming(byFinger)
      if (byFinger) onAim()
      if (arrow.current) arrow.current.style.transform = `translate(${x}px, ${y}px)`
      placeTip()
    },
    [onAim, placeTip],
  )
  // Nome novo tem outro tamanho: acerta o lugar antes de aparecer.
  useLayoutEffect(placeTip)
  // Sombra de contato sai da profundidade: no corte ela mostraria que a peça é oca, e no fluxo custa caro por quadro.
  const plain = useLab((state) => Boolean(state.extras.sangue || state.extras.impulsos || state.cut.on))

  return (
    <div className={css.stage} aria-hidden="true">
      <Canvas
        flat
        frameloop="demand"
        dpr={fine ? [1, 2] : [1, 1.5]}
        camera={{ fov: 26, near: 0.01, far: 30, position: [0, 0.9, 4.4] }}
        gl={{
          antialias: true,
          stencil: true,
          powerPreference: 'high-performance',
          toneMapping: NoToneMapping,
        }}
      >
        <Paper dark={dark} />
        <Lights detailed={detailed} />
        <Anatomy loaded={loaded} detailed={detailed} kinds={kinds} patches={patches} onHover={onHover} />
        <Tracker loaded={loaded} marks={marks} layer={layer} compass={compass} onDrawn={onDrawn} />
        <Photographer ref={camera} />
        <Rig ref={rig} loaded={loaded} />
        {detailed && !plain && (
          <EffectComposer multisampling={4} enableNormalPass={false} stencilBuffer>
            <N8AO
              aoRadius={0.05}
              distanceFalloff={0.6}
              intensity={2.4}
              color={dark ? '#000000' : '#3a2418'}
              halfRes={!fine}
              quality={fine ? 'medium' : 'performance'}
            />
          </EffectComposer>
        )}
      </Canvas>

      <div ref={layer} className={css.marks} data-names={names}>
        {marks.map((mark) => (
          <button
            key={mark.id}
            type="button"
            tabIndex={-1}
            hidden
            data-kind={mark.kind}
            data-chosen={mark.landmark !== undefined && mark.landmark === landmark}
            className={css.mark}
            onClick={() => onMark(mark)}
          >
            <span>{mark.text}</span>
          </button>
        ))}
      </div>

      {pointer && (
        <svg ref={arrow} className={css.arrow} data-on={aiming} viewBox="0 0 16 22" aria-hidden="true">
          <path d="M1 1v16l4.4-4.1 2.9 6.9 3-1.3-2.9-6.7h6z" />
        </svg>
      )}
      {/* Com a seta, o nome é também o botão que abre a ficha. Com o mouse, basta clicar na peça. */}
      <button
        ref={tip}
        type="button"
        tabIndex={-1}
        className={css.tip}
        data-tap={aiming}
        hidden={!under?.concept || !(names || aiming)}
        onClick={() => {
          if (!under?.concept) return
          const side = under.side === 'MEDIANO' ? undefined : (under.side as SideId)
          useLab.getState().select(under.concept.id, side)
        }}
      >
        {under?.concept && (
          <>
            <strong>{displayName(under.concept).text}</strong>
            {under.side !== 'MEDIANO' && ` · ${under.side.toLowerCase()}`}
            <small>
              {systemName(systemOf(under.model))}
              {aiming && ' · toque para abrir'}
            </small>
          </>
        )}
      </button>
    </div>
  )
}
