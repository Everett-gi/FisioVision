import { createRootRoute, createRoute, createRouter, Link, lazyRouteComponent } from '@tanstack/react-router'
import { type LayerId, parseLayers } from './lab/anatomy'
import { AccountPage } from './pages/account/AccountPage'
import {
  ConfirmEmailChangePage,
  ConfirmEmailPage,
  ForgotPasswordPage,
  LoginPage,
  PrivacyPage,
  RegisterPage,
  ResetPasswordPage,
} from './pages/account/AuthPages'
import { ContentItemPage } from './pages/admin/ContentItemPage'
import { ContentPage, type ContentTab } from './pages/admin/ContentPage'
import { PeoplePage } from './pages/admin/PeoplePage'
import { SourcesPage } from './pages/admin/SourcesPage'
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

const CONTENT_TABS: ContentTab[] = ['CONFERIR', 'PUBLICADAS', 'ARQUIVADAS', 'TODAS']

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
    path: '/entrar',
    component: LoginPage,
    validateSearch: (search: Record<string, unknown>): { erro?: string } => ({ erro: text(search.erro) }),
  }),
  createRoute({ getParentRoute: () => root, path: '/cadastrar', component: RegisterPage }),
  createRoute({ getParentRoute: () => root, path: '/confirmar-email', component: ConfirmEmailPage }),
  createRoute({ getParentRoute: () => root, path: '/confirmar-troca', component: ConfirmEmailChangePage }),
  createRoute({ getParentRoute: () => root, path: '/esqueci-senha', component: ForgotPasswordPage }),
  createRoute({ getParentRoute: () => root, path: '/redefinir-senha', component: ResetPasswordPage }),
  createRoute({ getParentRoute: () => root, path: '/privacidade', component: PrivacyPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/conta',
    component: AccountPage,
    validateSearch: (search: Record<string, unknown>): { vinculado?: string; erro?: string } => ({
      vinculado: text(search.vinculado),
      erro: text(search.erro),
    }),
  }),
  createRoute({ getParentRoute: () => root, path: '/admin', component: PeoplePage }),
  createRoute({
    getParentRoute: () => root,
    path: '/admin/conteudo',
    component: ContentPage,
    validateSearch: (search: Record<string, unknown>): { aba?: ContentTab; estrutura?: string } => ({
      aba: CONTENT_TABS.includes(search.aba as ContentTab) ? (search.aba as ContentTab) : undefined,
      estrutura: text(search.estrutura),
    }),
  }),
  createRoute({ getParentRoute: () => root, path: '/admin/fontes', component: SourcesPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/conteudo/$itemId', component: ContentItemPage }),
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
