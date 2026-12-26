import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Box,
  House,
  Layers,
  LibraryBig,
  ListChecks,
  LogIn,
  type LucideIcon,
  ShieldCheck,
  UserRound,
} from 'lucide-react'
import { Suspense, useEffect, useRef } from 'react'
import { Outlet, ScrollRestoration, useLocation } from 'react-router-dom'
import { api, forgetAccount, meQuery, noticeQuery, sessionEvents, unwrap } from '../api/client'
import { Link, MenuLink, useNavigate } from '../nav'
import { beforeLeaving, forgetDevice, useOffline } from '../offline'
import { AppButton } from './AppButton'
import { Skeleton } from './parts'
import ui from './parts.module.css'
import css from './Shell.module.css'
import { SourcesSwitch } from './sources'

const PLACES: {
  to: '/' | '/estudar' | '/questoes' | '/laboratorio' | '/acervo'
  label: string
  short?: string
  Icon: LucideIcon
}[] = [
  { to: '/', label: 'Início', Icon: House },
  { to: '/estudar', label: 'Estudar', Icon: Layers },
  { to: '/questoes', label: 'Questões', Icon: ListChecks },
  { to: '/laboratorio', label: 'Laboratório 3D', short: 'Lab 3D', Icon: Box },
  { to: '/acervo', label: 'Acervo', Icon: LibraryBig },
]

const TITLES: Record<string, string> = {
  '/': 'Início',
  '/estudar': 'Estudar',
  '/estudar/sessao': 'Revisão',
  '/estudar/leitura': 'Cartões de leitura',
  '/estudar/progresso': 'Seu progresso',
  '/questoes': 'Questões',
  '/questoes/desempenho': 'Desempenho nas questões',
  '/laboratorio': 'Laboratório 3D',
  '/acervo': 'Acervo',
  '/acervo/marcacoes': 'Suas marcações',
  '/videos': 'Vídeos',
  '/mapas': 'Mapas e linhas do tempo',
  '/casos': 'Casos clínicos',
  '/protocolos': 'Protocolos de exercícios',
  '/admin/mapas': 'Mapas e linhas do tempo',
  '/admin/casos': 'Casos clínicos',
  '/admin/protocolos': 'Protocolos de exercícios',
  '/admin/videos': 'Vídeos',
  '/entrar': 'Entrar',
  '/cadastrar': 'Criar conta',
  '/conta': 'Minha conta',
  '/admin': 'Administração',
  '/admin/conteudo': 'Conteúdo',
  '/admin/fontes': 'Fontes',
  '/admin/cartoes': 'Cartões',
  '/admin/questoes': 'Questões',
  '/admin/simulados': 'Simulados',
  '/privacidade': 'Aviso de privacidade',
}

function AccountLinks() {
  const client = useQueryClient()
  const navigate = useNavigate()
  const me = useQuery(meQuery)
  const reachable = useOffline((state) => state.reachable)
  const logout = useMutation({
    mutationFn: async () => {
      const waiting = await beforeLeaving()
      const lose =
        waiting === 1
          ? 'Uma coisa que você estudou sem internet ainda não foi enviada. Se sair agora, ela se perde. Sair mesmo assim?'
          : `${waiting} coisas que você estudou sem internet ainda não foram enviadas. Se sair agora, elas se perdem. Sair mesmo assim?`
      if (waiting > 0 && !confirm(lose)) return false
      unwrap(await api.POST('/api/v1/auth/logout'))
      return true
    },
    onSuccess: async (left) => {
      if (!left) return
      await forgetDevice()
      await navigate({ to: '/' })
      forgetAccount(client)
    },
    // Sem cofre, sair sempre limpa a tela, como antes. Com cofre, a pessoa continua dentro e tenta de novo.
    onError: async () => {
      if (useOffline.getState().installed) return
      await navigate({ to: '/' })
      forgetAccount(client)
    },
  })
  useEffect(() => {
    const ended = () => forgetAccount(client)
    sessionEvents.addEventListener('ended', ended)
    return () => sessionEvents.removeEventListener('ended', ended)
  }, [client])

  if (me.isPending) return null
  if (!me.data) {
    return (
      <Link to="/entrar" className={css.account}>
        <LogIn size={20} aria-hidden="true" /> Entrar
      </Link>
    )
  }
  const admin = me.data.permissions.some((p) =>
    ['usuario:gerenciar', 'auditoria:ler', 'conteudo:publicar'].includes(p),
  )
  return (
    <div className={css.accountGroup} data-owner={admin}>
      {admin && (
        <Link
          to={me.data.permissions.includes('conteudo:publicar') ? '/admin/conteudo' : '/admin'}
          search={{}}
          className={css.account}
        >
          <ShieldCheck size={20} aria-hidden="true" /> Administração
        </Link>
      )}
      <Link to="/conta" search={{}} className={css.account}>
        <UserRound size={20} aria-hidden="true" /> {me.data.name.split(' ')[0]}
      </Link>
      <AppButton me={me.data} />
      <button
        type="button"
        className={css.logout}
        onClick={() => logout.mutate()}
        // Sair precisa do servidor: é ele que encerra a sessão deste aparelho.
        disabled={logout.isPending || !reachable}
        title={reachable ? undefined : 'Conecte à internet para sair da conta'}
      >
        Sair
      </button>
    </div>
  )
}

/** Aviso de privacidade mudou de versão: a pessoa vê o que mudou antes de seguir. */
function NoticeGate() {
  const client = useQueryClient()
  const me = useQuery(meQuery)
  const notice = useQuery({ ...noticeQuery, enabled: me.data?.noticeAcknowledged === false })
  const acknowledge = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/me/privacy-notice', { body: { noticeVersion: notice.data?.version ?? '' } }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }),
  })
  if (me.data?.noticeAcknowledged !== false || !notice.data) return null
  return (
    <section className={css.gate} aria-label="Aviso de privacidade atualizado">
      <p>
        O aviso de privacidade mudou. <Link to="/privacidade">Leia a versão nova</Link>.
      </p>
      <button
        type="button"
        className={ui.button}
        onClick={() => acknowledge.mutate()}
        disabled={acknowledge.isPending}
      >
        Li o aviso
      </button>
    </section>
  )
}

export function Shell() {
  const { pathname: path } = useLocation()
  const main = useRef<HTMLElement>(null)
  const previous = useRef(path)

  // Troca de página: leitor de tela e teclado recomeçam no conteúdo, não no meio do menu.
  useEffect(() => {
    if (TITLES[path]) document.title = `${TITLES[path]} · fisionation`
    if (previous.current !== path) main.current?.focus({ preventScroll: true })
    previous.current = path
  }, [path])

  return (
    <div className={css.shell} data-atlas={path === '/laboratorio'}>
      <a className={css.skip} href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className={css.rail}>
        <Link to="/" className={css.brand} aria-label="fisionation, início">
          <img src="/favicon.svg" alt="" width="32" height="32" />
          <span>fisionation</span>
        </Link>
        <nav aria-label="Principal">
          <ul className={css.nav}>
            {PLACES.map(({ to, label, short, Icon }) => (
              <li key={to}>
                <MenuLink
                  to={to}
                  exact={to === '/'}
                  className={css.place}
                  activeClassName={`${css.place} fita`}
                >
                  <Icon size={20} aria-hidden="true" />
                  <span className={short && css.long}>{label}</span>
                  {short && <span className={css.short}>{short}</span>}
                </MenuLink>
              </li>
            ))}
          </ul>
        </nav>
        <SourcesSwitch />
        <AccountLinks />
      </header>
      <ScrollRestoration />
      <main id="conteudo" ref={main} tabIndex={-1} className={css.main}>
        <NoticeGate />
        <Suspense fallback={<Skeleton lines={8} label="Carregando a página" />}>
          <Outlet />
        </Suspense>
      </main>
    </div>
  )
}
