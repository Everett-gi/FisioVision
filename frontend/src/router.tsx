import { createRootRoute, createRoute, createRouter, Link, lazyRouteComponent } from '@tanstack/react-router'
import type { CardField, Difficulty, MarkColor, QuestionType, QuizSearch, StudySearch } from './api/client'
import { CasePage, CasesPage, RunPage } from './clinical/CasePages'
import { ProtocolPage, ProtocolsPage } from './clinical/ProtocolPages'
import { type LayerId, parseLayers } from './lab/anatomy'
import { DiagramPage, MapsPage } from './maps/MapsPages'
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
import { CardsPage, type CardTab } from './pages/admin/CardsPage'
import {
  CaseEditPage,
  CasesAdminPage,
  ProtocolEditPage,
  ProtocolsAdminPage,
} from './pages/admin/ClinicalAdminPages'
import { ContentItemPage } from './pages/admin/ContentItemPage'
import { ContentPage, type ContentTab } from './pages/admin/ContentPage'
import { DiagramEditPage, DiagramsAdminPage } from './pages/admin/DiagramsAdminPage'
import { PeoplePage } from './pages/admin/PeoplePage'
import { QuestionEditPage } from './pages/admin/QuestionEditPage'
import { QuestionsPage, type QuestionTab } from './pages/admin/QuestionsPage'
import { QuizEditPage, QuizzesPage } from './pages/admin/QuizzesPage'
import { SourcesPage } from './pages/admin/SourcesPage'
import { VideoEditPage, VideosAdminPage } from './pages/admin/VideosAdminPage'
import { HomePage } from './pages/HomePage'
import { LibraryPage } from './pages/LibraryPage'
import { RegionPage } from './pages/RegionPage'
import { AttemptPage } from './quiz/AttemptPage'
import { QuizPage } from './quiz/QuizPage'
import { QuizStatsPage } from './quiz/QuizStatsPage'
import { DIFFICULTIES, TYPES } from './quiz/words'
import { MarksPage } from './reader/MarksPage'
import { COLORS } from './reader/words'
import { ProgressPage } from './study/ProgressPage'
import { SessionPage } from './study/SessionPage'
import { StudyPage } from './study/StudyPage'
import { FIELDS } from './study/words'
import { Notice } from './ui/parts'
import { Shell } from './ui/Shell'
import { VideoPage, VideosPage } from './video/VideoPages'

export interface LabSearch {
  regiao?: string
  camadas?: string
  estrutura?: string
}

const CONTENT_TABS: ContentTab[] = ['CONFERIR', 'PUBLICADAS', 'ARQUIVADAS', 'TODAS']
const CARD_TABS: CardTab[] = ['CONFERIR', 'NO_AR', 'ARQUIVADOS']
const QUESTION_TABS: QuestionTab[] = ['CONFERIR', 'NO_AR', 'ARQUIVADAS']

const text = (value: unknown) => (typeof value === 'string' && value ? value : undefined)
const studySearch = (search: Record<string, unknown>): StudySearch => ({
  regiao: text(search.regiao),
  tema: text(search.tema),
  tipo: FIELDS.includes(search.tipo as CardField) ? (search.tipo as CardField) : undefined,
})

const quizSearch = (search: Record<string, unknown>): QuizSearch => ({
  regiao: text(search.regiao),
  tema: text(search.tema),
  tipo: TYPES.includes(search.tipo as QuestionType) ? (search.tipo as QuestionType) : undefined,
  dificuldade: DIFFICULTIES.includes(search.dificuldade as Difficulty)
    ? (search.dificuldade as Difficulty)
    : undefined,
})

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
    path: '/acervo/ler/$sourceId',
    // O pdf.js é pesado; só baixa quem abre um PDF.
    component: lazyRouteComponent(() => import('./reader/ReaderPage'), 'ReaderPage'),
    validateSearch: (search: Record<string, unknown>): { pagina?: number } => {
      const page = Number(search.pagina)
      return { pagina: Number.isInteger(page) && page > 0 ? page : undefined }
    },
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/acervo/marcacoes',
    component: MarksPage,
    validateSearch: (search: Record<string, unknown>): { q?: string; cor?: MarkColor } => ({
      q: text(search.q),
      cor: COLORS.includes(search.cor as MarkColor) ? (search.cor as MarkColor) : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/estudar',
    component: StudyPage,
    validateSearch: studySearch,
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/estudar/sessao',
    component: SessionPage,
    validateSearch: studySearch,
  }),
  createRoute({ getParentRoute: () => root, path: '/estudar/progresso', component: ProgressPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/questoes',
    component: QuizPage,
    validateSearch: quizSearch,
  }),
  createRoute({ getParentRoute: () => root, path: '/questoes/tentativa/$attemptId', component: AttemptPage }),
  createRoute({ getParentRoute: () => root, path: '/questoes/desempenho', component: QuizStatsPage }),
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
  createRoute({
    getParentRoute: () => root,
    path: '/admin/cartoes',
    component: CardsPage,
    validateSearch: (search: Record<string, unknown>): { aba?: CardTab } => ({
      aba: CARD_TABS.includes(search.aba as CardTab) ? (search.aba as CardTab) : undefined,
    }),
  }),
  createRoute({ getParentRoute: () => root, path: '/admin/conteudo/$itemId', component: ContentItemPage }),
  createRoute({
    getParentRoute: () => root,
    path: '/admin/questoes',
    component: QuestionsPage,
    validateSearch: (search: Record<string, unknown>): { aba?: QuestionTab } => ({
      aba: QUESTION_TABS.includes(search.aba as QuestionTab) ? (search.aba as QuestionTab) : undefined,
    }),
  }),
  createRoute({
    getParentRoute: () => root,
    path: '/admin/questoes/$questionId',
    component: QuestionEditPage,
  }),
  createRoute({ getParentRoute: () => root, path: '/admin/simulados', component: QuizzesPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/simulados/$quizId', component: QuizEditPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/videos', component: VideosAdminPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/videos/$videoId', component: VideoEditPage }),
  createRoute({ getParentRoute: () => root, path: '/videos', component: VideosPage }),
  createRoute({ getParentRoute: () => root, path: '/mapas', component: MapsPage }),
  createRoute({ getParentRoute: () => root, path: '/mapas/$diagramId', component: DiagramPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/mapas', component: DiagramsAdminPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/mapas/$diagramId', component: DiagramEditPage }),
  createRoute({ getParentRoute: () => root, path: '/casos', component: CasesPage }),
  createRoute({ getParentRoute: () => root, path: '/casos/$caseId', component: CasePage }),
  createRoute({ getParentRoute: () => root, path: '/casos/percurso/$runId', component: RunPage }),
  createRoute({ getParentRoute: () => root, path: '/protocolos', component: ProtocolsPage }),
  createRoute({ getParentRoute: () => root, path: '/protocolos/$protocolId', component: ProtocolPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/casos', component: CasesAdminPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/casos/$itemId', component: CaseEditPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/protocolos', component: ProtocolsAdminPage }),
  createRoute({ getParentRoute: () => root, path: '/admin/protocolos/$itemId', component: ProtocolEditPage }),
  createRoute({ getParentRoute: () => root, path: '/videos/$videoId', component: VideoPage }),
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
