import { createBrowserRouter, useRouteError } from 'react-router-dom'
import { CasePage, CasesPage, RunPage } from './clinical/CasePages'
import { ProtocolPage, ProtocolsPage } from './clinical/ProtocolPages'
import { DiagramPage, MapsPage } from './maps/MapsPages'
import { Link } from './nav'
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
import { CardsPage } from './pages/admin/CardsPage'
import {
  CaseEditPage,
  CasesAdminPage,
  ProtocolEditPage,
  ProtocolsAdminPage,
} from './pages/admin/ClinicalAdminPages'
import { ContentItemPage } from './pages/admin/ContentItemPage'
import { ContentPage } from './pages/admin/ContentPage'
import { DiagramEditPage, DiagramsAdminPage } from './pages/admin/DiagramsAdminPage'
import { PeoplePage } from './pages/admin/PeoplePage'
import { QuestionEditPage } from './pages/admin/QuestionEditPage'
import { QuestionsPage } from './pages/admin/QuestionsPage'
import { QuizEditPage, QuizzesPage } from './pages/admin/QuizzesPage'
import { SourcesPage } from './pages/admin/SourcesPage'
import { VideoEditPage, VideosAdminPage } from './pages/admin/VideosAdminPage'
import { HomePage } from './pages/HomePage'
import { LibraryPage } from './pages/LibraryPage'
import { RegionPage } from './pages/RegionPage'
import { AttemptPage } from './quiz/AttemptPage'
import { QuizPage } from './quiz/QuizPage'
import { QuizStatsPage } from './quiz/QuizStatsPage'
import { MarksPage } from './reader/MarksPage'
import { ProgressPage } from './study/ProgressPage'
import { ReadPage } from './study/ReadPage'
import { SessionPage } from './study/SessionPage'
import { StudyPage } from './study/StudyPage'
import { Notice } from './ui/parts'
import { Shell } from './ui/Shell'
import { VideoPage, VideosPage } from './video/VideoPages'

function NotFound() {
  return (
    <Notice title="Esta página não existe">
      O endereço pode ter mudado. <Link to="/">Voltar ao início</Link>
    </Notice>
  )
}

function Crashed() {
  console.error(useRouteError())
  return (
    <Notice title="A página travou" retry={() => location.reload()}>
      Foi um erro nosso, não seu. Tentar de novo costuma resolver.
    </Notice>
  )
}

export const router = createBrowserRouter([
  {
    Component: Shell,
    children: [
      {
        // O erro de uma página aparece no lugar dela, com o menu em volta.
        ErrorBoundary: Crashed,
        children: [
          { path: '/', Component: HomePage },
          { path: '/regioes/:regionId', Component: RegionPage },
          { path: '/acervo', Component: LibraryPage },
          {
            path: '/acervo/ler/:sourceId',
            // O pdf.js é pesado; só baixa quem abre um PDF.
            lazy: async () => ({ Component: (await import('./reader/ReaderPage')).ReaderPage }),
          },
          { path: '/acervo/marcacoes', Component: MarksPage },
          { path: '/estudar', Component: StudyPage },
          { path: '/estudar/sessao', Component: SessionPage },
          { path: '/estudar/leitura', Component: ReadPage },
          { path: '/estudar/progresso', Component: ProgressPage },
          { path: '/questoes', Component: QuizPage },
          { path: '/questoes/tentativa/:attemptId', Component: AttemptPage },
          { path: '/questoes/desempenho', Component: QuizStatsPage },
          { path: '/entrar', Component: LoginPage },
          { path: '/cadastrar', Component: RegisterPage },
          { path: '/confirmar-email', Component: ConfirmEmailPage },
          { path: '/confirmar-troca', Component: ConfirmEmailChangePage },
          { path: '/esqueci-senha', Component: ForgotPasswordPage },
          { path: '/redefinir-senha', Component: ResetPasswordPage },
          { path: '/privacidade', Component: PrivacyPage },
          { path: '/conta', Component: AccountPage },
          { path: '/admin', Component: PeoplePage },
          { path: '/admin/conteudo', Component: ContentPage },
          { path: '/admin/fontes', Component: SourcesPage },
          { path: '/admin/cartoes', Component: CardsPage },
          { path: '/admin/conteudo/:itemId', Component: ContentItemPage },
          { path: '/admin/questoes', Component: QuestionsPage },
          { path: '/admin/questoes/:questionId', Component: QuestionEditPage },
          { path: '/admin/simulados', Component: QuizzesPage },
          { path: '/admin/simulados/:quizId', Component: QuizEditPage },
          { path: '/admin/videos', Component: VideosAdminPage },
          { path: '/admin/videos/:videoId', Component: VideoEditPage },
          { path: '/videos', Component: VideosPage },
          { path: '/mapas', Component: MapsPage },
          { path: '/mapas/:diagramId', Component: DiagramPage },
          { path: '/admin/mapas', Component: DiagramsAdminPage },
          { path: '/admin/mapas/:diagramId', Component: DiagramEditPage },
          { path: '/casos', Component: CasesPage },
          { path: '/casos/:caseId', Component: CasePage },
          { path: '/casos/percurso/:runId', Component: RunPage },
          { path: '/protocolos', Component: ProtocolsPage },
          { path: '/protocolos/:protocolId', Component: ProtocolPage },
          { path: '/admin/casos', Component: CasesAdminPage },
          { path: '/admin/casos/:itemId', Component: CaseEditPage },
          { path: '/admin/protocolos', Component: ProtocolsAdminPage },
          { path: '/admin/protocolos/:itemId', Component: ProtocolEditPage },
          { path: '/videos/:videoId', Component: VideoPage },
          {
            path: '/laboratorio',
            // O laboratório traz o three.js junto; só baixa quem entra nele.
            lazy: async () => ({ Component: (await import('./pages/LabPage')).LabPage }),
          },
          { path: '*', Component: NotFound },
        ],
      },
    ],
  },
])
