import { useQueries } from '@tanstack/react-query'
import type { Group } from 'three'
import { type Model, modelUrl } from '../api/client'
import type { LayerId } from './anatomy'

export interface LayerScene {
  layer: LayerId
  scene: Group
}

async function loadScene(model: Model): Promise<LayerScene> {
  const [{ GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/libs/meshopt_decoder.module.js'),
  ])
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(modelUrl(model))
  return { layer: model.id as LayerId, scene }
}

/** Cada camada baixa quando é ligada pela primeira vez e fica na memória. Uma falha não derruba as outras. */
export function useScenes(models: Model[], enabled: boolean) {
  return useQueries({
    queries: models.map((model) => ({
      queryKey: ['scene', model.id, model.version],
      queryFn: () => loadScene(model),
      enabled: enabled && model.available,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: Number.POSITIVE_INFINITY,
      structuralSharing: false,
      retry: 1,
    })),
    combine: (results) => ({
      scenes: results.flatMap((r) => (r.data ? [r.data] : [])),
      loading: results.some((r) => r.isFetching),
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
