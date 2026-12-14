import { createRootRoute, createRoute, createRouter, Link, lazyRouteComponent } from '@tanstack/react-router'
import { type LayerId, parseLayers } from './lab/anatomy'
import { HomePage } from './pages/HomePage'
import { LibraryPage } from './pages/LibraryPage'
import { RegionPage } from './pages/RegionPage'
import { Notice } from './ui/parts'
import { Shell } from './ui/Shell'

export interface LabSearch {
  regiao?: string
  camadas?: string
  estrutura?: string
}

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
export const layersParam = (layers: LayerId[]) => parseLayers(layers.join(',')).join(',')

const root = createRootRoute({
  component: Shell,
  notFoundComponent: () => (
    <Notice title="Esta página não existe">
      O endereço pode ter mudado. <Link to="/">Voltar ao início</Link>
    </Notice>
  ),
  errorComponent: ({ reset }) => (
    <Notice title="A página travou" retry={reset}>
      Foi um erro nosso, não seu. Tentar de novo costuma resolver.
    </Notice>
  ),
})

const routeTree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: HomePage }),
  createRoute({ getParentRoute: () => root, path: '/regioes/$regionId', component: RegionPage }),
  createRoute({ getParentRoute: () => root, path: '/acervo', component: LibraryPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/laboratorio',
    // O laboratório traz o three.js junto; só baixa quem entra nele.
    component: lazyRouteComponent(() => import('./pages/LabPage'), 'LabPage'),
    validateSearch: (search: Record<string, unknown>): LabSearch => ({
      regiao: text(search.regiao),
      camadas: text(search.camadas),
      estrutura: text(search.estrutura),
    }),
  }),
])

export const router = createRouter({ routeTree, defaultPreload: 'intent', scrollRestoration: true })

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
