import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { meQuery } from '../../api/client'
import css from './admin.module.css'

/** Só o dono do app chega aqui. Cada parte aparece se a conta tiver a permissão dela. */
export function useAdmin() {
  const me = useQuery(meQuery)
  const has = (p: string) => Boolean(me.data?.permissions.includes(p))
  return {
    loading: me.isPending,
    content: has('conteudo:publicar'),
    people: has('usuario:gerenciar'),
    audit: has('auditoria:ler'),
  }
}

export function AdminNav() {
  const can = useAdmin()
  const links = [
    can.content && { to: '/admin/conteudo', label: 'Conteúdo' },
    can.content && { to: '/admin/cartoes', label: 'Cartões' },
    can.content && { to: '/admin/questoes', label: 'Questões' },
    can.content && { to: '/admin/simulados', label: 'Simulados' },
    can.content && { to: '/admin/videos', label: 'Vídeos' },
    can.content && { to: '/admin/mapas', label: 'Mapas' },
    can.content && { to: '/admin/casos', label: 'Casos' },
    can.content && { to: '/admin/protocolos', label: 'Protocolos' },
    can.content && { to: '/admin/fontes', label: 'Fontes' },
    (can.people || can.audit) && { to: '/admin', label: 'Pessoas e auditoria' },
  ].filter(Boolean) as {
    to:
      | '/admin'
      | '/admin/conteudo'
      | '/admin/cartoes'
      | '/admin/questoes'
      | '/admin/simulados'
      | '/admin/videos'
      | '/admin/mapas'
      | '/admin/casos'
      | '/admin/protocolos'
      | '/admin/fontes'
    label: string
  }[]
  return (
    <nav aria-label="Administração" className={css.tabs}>
      {links.map(({ to, label }) => (
        <Link
          key={to}
          to={to}
          search={{}}
          activeOptions={{ exact: to === '/admin' }}
          activeProps={{ className: `${css.tab} fita`, 'aria-current': 'page' }}
          inactiveProps={{ className: css.tab }}
        >
          {label}
        </Link>
      ))}
    </nav>
  )
}
