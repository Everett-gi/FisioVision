import { useQueries } from '@tanstack/react-query'
import type { Concept } from '../../api/client'
import { type Model, modelUrl } from '../../api/client'
import { type Piece, piecesOf } from './piece'

export interface Loaded {
  model: string
  pieces: Piece[]
}

async function load(model: Model, light: boolean, owners: ReadonlyMap<string, Concept>): Promise<Loaded> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ])
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.loadAsync(modelUrl(model, light))
  return { model: model.id, pieces: piecesOf(scene, model.id, owners) }
}

/** Cada sistema baixa quando é ligado pela primeira vez e fica na memória. Uma falha não derruba os outros. */
export function useModels(
  models: Model[],
  light: boolean,
  owners: ReadonlyMap<string, Concept>,
  enabled: boolean,
) {
  return useQueries({
    queries: models.map((model) => ({
      queryKey: ['scene', model.id, light ? model.light?.version : model.version],
      queryFn: () => load(model, light, owners),
      enabled: enabled && model.available,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: Number.POSITIVE_INFINITY,
      structuralSharing: false,
      retry: 1,
    })),
    combine: (results) => ({
      loaded: results.flatMap((r) => (r.data ? [r.data] : [])),
      loading: models.filter((_, i) => results[i]?.isFetching).map((model) => model.name),
      failed: results.some((r) => r.isError),
      retry: () => {
        for (const r of results) if (r.isError) void r.refetch()
      },
    }),
  })
}

export function hasWebGL(): boolean {
  try {
    return document.createElement('canvas').getContext('webgl2') !== null
  } catch {
    return false
  }
}

/** Celular, computador com pouca memória e computador sem placa de vídeo começam na versão leve. */
export function prefersLight(): boolean {
  const memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8
  if (memory <= 4 || matchMedia('(pointer: coarse)').matches) return true
  const gl = document.createElement('canvas').getContext('webgl2')
  const slow = gl !== null && drawsWithoutCard(gl)
  gl?.getExtension('WEBGL_lose_context')?.loseContext()
  return slow
}

/** Sem placa, ou com ela desligada, o navegador desenha pelo processador, e o nome do desenhista conta isso. */
export function drawsWithoutCard(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  return /swiftshader|llvmpipe|software|basic render/i.test(name)
}
