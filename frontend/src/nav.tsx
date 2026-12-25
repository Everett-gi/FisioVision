import type { ComponentProps, ReactNode } from 'react'
import { useCallback, useMemo } from 'react'
import {
  matchPath,
  type NavigateOptions,
  Link as RouterLink,
  useLocation,
  useNavigate as useRouterNavigate,
  useParams as useRouterParams,
  useSearchParams,
} from 'react-router-dom'
import type { CardField, Difficulty, MarkColor, QuestionType, QuizSearch, StudySearch } from './api/client'
import type { LabSearch } from './lab/address'
import { readLabSearch } from './lab/address'
import { SYSTEM_IDS, type SystemId } from './lab/systems'
import type { CardTab } from './pages/admin/CardsPage'
import type { ContentTab } from './pages/admin/ContentPage'
import type { QuestionTab } from './pages/admin/QuestionsPage'
import { DIFFICULTIES, TYPES } from './quiz/words'
import { COLORS } from './reader/words'
import { FIELDS } from './study/words'

/*
 * Links com tipo sobre o React Router: endereço errado, parâmetro faltando ou filtro que não existe
 * não compilam. O que vem do endereço passa por um leitor, então valor inventado vira "sem filtro".
 */

const text = (value: string | null) => value || undefined
const oneOf = <T extends string>(options: readonly T[], value: string | null) =>
  options.includes(value as T) ? (value as T) : undefined
const positive = (value: string | null) => {
  const number = Number(value)
  return Number.isInteger(number) && number > 0 ? number : undefined
}
const none = () => ({})

const study = (q: URLSearchParams): StudySearch => ({
  regiao: text(q.get('regiao')),
  sistema: oneOf(SYSTEM_IDS, q.get('sistema')),
  tema: text(q.get('tema')),
  tipo: oneOf<CardField>(FIELDS, q.get('tipo')),
})
const CONTENT_TABS: ContentTab[] = ['CONFERIR', 'PUBLICADAS', 'ARQUIVADAS', 'TODAS']
const CARD_TABS: CardTab[] = ['CONFERIR', 'NO_AR', 'ARQUIVADOS']
const QUESTION_TABS: QuestionTab[] = ['CONFERIR', 'NO_AR', 'ARQUIVADAS']

/** Todo endereço do app e o que ele aceita depois do "?". */
const SEARCH = {
  '/': none,
  '/regioes/:regionId': none,
  '/acervo': none,
  '/acervo/ler/:sourceId': (q: URLSearchParams): { pagina?: number } => ({
    pagina: positive(q.get('pagina')),
  }),
  '/acervo/marcacoes': (q: URLSearchParams): { q?: string; cor?: MarkColor } => ({
    q: text(q.get('q')),
    cor: oneOf<MarkColor>(COLORS, q.get('cor')),
  }),
  '/estudar': study,
  '/estudar/sessao': study,
  '/estudar/leitura': (q: URLSearchParams): { regiao?: string; sistema?: SystemId; estrutura?: string } => ({
    regiao: text(q.get('regiao')),
    sistema: oneOf(SYSTEM_IDS, q.get('sistema')),
    estrutura: text(q.get('estrutura')),
  }),
  '/estudar/progresso': none,
  '/questoes': (q: URLSearchParams): QuizSearch => ({
    estrutura: text(q.get('estrutura')),
    regiao: text(q.get('regiao')),
    tema: text(q.get('tema')),
    tipo: oneOf<QuestionType>(TYPES, q.get('tipo')),
    dificuldade: oneOf<Difficulty>(DIFFICULTIES, q.get('dificuldade')),
  }),
  '/questoes/tentativa/:attemptId': (q: URLSearchParams): { questao?: number } => ({
    questao: positive(q.get('questao')),
  }),
  '/questoes/desempenho': none,
  '/entrar': (q: URLSearchParams): { erro?: string } => ({ erro: text(q.get('erro')) }),
  '/cadastrar': none,
  '/confirmar-email': none,
  '/confirmar-troca': none,
  '/esqueci-senha': none,
  '/redefinir-senha': none,
  '/privacidade': none,
  '/conta': (q: URLSearchParams): { vinculado?: string; erro?: string } => ({
    vinculado: text(q.get('vinculado')),
    erro: text(q.get('erro')),
  }),
  '/admin': none,
  '/admin/conteudo': (q: URLSearchParams): { aba?: ContentTab; estrutura?: string } => ({
    aba: oneOf(CONTENT_TABS, q.get('aba')),
    estrutura: text(q.get('estrutura')),
  }),
  '/admin/conteudo/:itemId': none,
  '/admin/fontes': none,
  '/admin/cartoes': (q: URLSearchParams): { aba?: CardTab } => ({ aba: oneOf(CARD_TABS, q.get('aba')) }),
  '/admin/questoes': (q: URLSearchParams): { aba?: QuestionTab } => ({
    aba: oneOf(QUESTION_TABS, q.get('aba')),
  }),
  '/admin/questoes/:questionId': none,
  '/admin/simulados': none,
  '/admin/simulados/:quizId': none,
  '/admin/videos': none,
  '/admin/videos/:videoId': none,
  '/admin/mapas': none,
  '/admin/mapas/:diagramId': none,
  '/admin/casos': none,
  '/admin/casos/:itemId': none,
  '/admin/protocolos': none,
  '/admin/protocolos/:itemId': none,
  '/videos': none,
  '/videos/:videoId': none,
  '/mapas': none,
  '/mapas/:diagramId': none,
  '/casos': none,
  '/casos/:caseId': none,
  '/casos/percurso/:runId': none,
  '/protocolos': none,
  '/protocolos/:protocolId': none,
  '/laboratorio': (q: URLSearchParams): LabSearch => readLabSearch(q),
} as const

export type Path = keyof typeof SEARCH
export type SearchOf<P extends Path> = ReturnType<(typeof SEARCH)[P]>
type ParamNames<P extends string> = P extends `${string}:${infer Name}/${infer Rest}`
  ? Name | ParamNames<Rest>
  : P extends `${string}:${infer Name}`
    ? Name
    : never
type ParamsOf<P extends Path> = Record<ParamNames<P>, string>

export type Target<P extends Path> = { to: P; search?: SearchOf<P>; hash?: string } & ([
  ParamNames<P>,
] extends [never]
  ? { params?: undefined }
  : { params: ParamsOf<P> })

/** O endereço por extenso. Filtro vazio não aparece nele. */
export function href<P extends Path>({ to, params, search, hash }: Target<P>): string {
  const path = Object.entries((params ?? {}) as Record<string, string>).reduce(
    (result, [name, value]) => result.replace(`:${name}`, encodeURIComponent(value)),
    to as string,
  )
  const query = new URLSearchParams()
  for (const [name, value] of Object.entries((search ?? {}) as Record<string, unknown>))
    if (value !== undefined && value !== '') query.set(name, String(value))
  const tail = query.size ? `?${query.toString().replaceAll('%2C', ',')}` : ''
  return `${path}${tail}${hash ? `#${encodeURIComponent(hash)}` : ''}`
}

type LinkProps<P extends Path> = Target<P> &
  Omit<ComponentProps<typeof RouterLink>, 'to'> & { children?: ReactNode }

export function Link<P extends Path>({ to, params, search, hash, ...rest }: LinkProps<P>) {
  return <RouterLink to={href({ to, params, search, hash } as Target<P>)} {...rest} />
}

/** Link de menu: marca onde a pessoa está. `exact` é para o endereço que é começo de todos os outros. */
export function MenuLink<P extends Path>({
  exact = false,
  className,
  activeClassName,
  ...rest
}: LinkProps<P> & { exact?: boolean; activeClassName: string }) {
  const { pathname } = useLocation()
  const active = matchPath({ path: rest.to, end: exact }, pathname) !== null
  return (
    <Link
      {...(rest as unknown as LinkProps<P>)}
      className={active ? activeClassName : className}
      aria-current={active ? 'page' : undefined}
    />
  )
}

export function useNavigate() {
  const navigate = useRouterNavigate()
  return useCallback(
    <P extends Path>(target: Target<P> & Pick<NavigateOptions, 'replace' | 'state'>) => {
      const { replace, state, ...place } = target
      const path = href(place as unknown as Target<P>)
      // Trocar filtro na mesma página não joga a pessoa de volta para o topo.
      const preventScrollReset = path.split('?')[0] === window.location.pathname
      return navigate(path, { replace, state, preventScrollReset })
    },
    [navigate],
  )
}

/** O que está depois do "?", já lido e conferido. */
export function useSearch<P extends Path>(path: P): SearchOf<P> {
  const [query] = useSearchParams()
  return useMemo(() => SEARCH[path](query) as SearchOf<P>, [path, query])
}

export function useParams<P extends Path>(_path: P): ParamsOf<P> {
  return useRouterParams() as unknown as ParamsOf<P>
}
