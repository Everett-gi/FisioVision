import { queryOptions } from '@tanstack/react-query'
import createClient from 'openapi-fetch'
import type { components, paths } from './schema'

type Schemas = components['schemas']
export type Region = Schemas['TaxonomyNodeView']
export type Source = Schemas['SourceView']
export type Catalog = Schemas['AnatomyCatalogView']
export type Concept = Schemas['AnatomyConceptView']
export type Model = Schemas['AnatomyModelView']
export type CitedName = Schemas['CitedName']

const api = createClient<paths>({ baseUrl: '/', fetch: (request) => globalThis.fetch(request) })

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

function unwrap<T>({ data, response }: { data?: T; response: Response }): T {
  if (data === undefined) throw new ApiError(response.status, `A API respondeu ${response.status}`)
  return data
}

// Catálogo muda quando o servidor reinicia com conteúdo novo, não enquanto se estuda.
const staleTime = 10 * 60_000

export const regionsQuery = queryOptions({
  queryKey: ['regions'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/regions', { signal })),
})

export const sourcesQuery = queryOptions({
  queryKey: ['sources'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/sources', { signal })),
})

export const catalogQuery = queryOptions({
  queryKey: ['anatomy'],
  staleTime,
  queryFn: async ({ signal }) => unwrap(await api.GET('/api/v1/anatomy/catalog', { signal })),
})

export const modelUrl = (model: Model) => `/api/v1/anatomy/models/${model.id}/${model.version}.glb`
