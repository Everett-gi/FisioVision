import { Link, Outlet, useRouterState } from '@tanstack/react-router'
import { Box, House, LibraryBig } from 'lucide-react'
import { useEffect, useRef } from 'react'
import css from './Shell.module.css'

const PLACES = [
  { to: '/', label: 'Início', Icon: House },
  { to: '/laboratorio', label: 'Laboratório 3D', Icon: Box },
  { to: '/acervo', label: 'Acervo', Icon: LibraryBig },
] as const

const TITLES: Record<string, string> = {
  '/': 'Início',
  '/laboratorio': 'Laboratório 3D',
  '/acervo': 'Acervo',
}

export function Shell() {
  const path = useRouterState({ select: (state) => state.location.pathname })
  const main = useRef<HTMLElement>(null)
  const previous = useRef(path)

  // Troca de página: leitor de tela e teclado recomeçam no conteúdo, não no meio do menu.
  useEffect(() => {
    if (TITLES[path]) document.title = `${TITLES[path]} · FisioVision`
    if (previous.current !== path) main.current?.focus({ preventScroll: true })
    previous.current = path
  }, [path])

  return (
    <div className={css.shell}>
      <a className={css.skip} href="#conteudo">
        Pular para o conteúdo
      </a>
      <header className={css.rail}>
        <Link to="/" className={css.brand} aria-label="FisioVision, início">
          <img src="/favicon.svg" alt="" width="32" height="32" />
          <span>FisioVision</span>
        </Link>
        <nav aria-label="Principal">
          <ul className={css.nav}>
            {PLACES.map(({ to, label, Icon }) => (
              <li key={to}>
                <Link
                  to={to}
                  activeOptions={{ exact: to === '/', includeSearch: false }}
                  activeProps={{ className: `${css.place} fita` }}
                  inactiveProps={{ className: css.place }}
                >
                  <Icon size={20} aria-hidden="true" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="conteudo" ref={main} tabIndex={-1} className={css.main}>
        <Outlet />
      </main>
    </div>
  )
}
