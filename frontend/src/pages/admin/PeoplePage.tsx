import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useDeferredValue, useEffect, useState } from 'react'
import { type AuditPage, api, meQuery, type UserPage, type UserRow, unwrap } from '../../api/client'
import { formCss as css, FormError } from '../../ui/forms'
import { Notice, Skeleton } from '../../ui/parts'
import { AdminNav } from './AdminNav'
import ad from './admin.module.css'

const ACTIONS: Record<string, string> = {
  CONTA_CRIADA: 'Conta criada',
  EMAIL_CONFIRMADO: 'E-mail confirmado',
  EMAIL_TROCADO: 'E-mail trocado',
  LOGIN: 'Entrada',
  LOGOUT: 'Saída',
  SESSAO_ENCERRADA: 'Aparelho desconectado',
  REFRESH_REUTILIZADO: 'Sessão copiada e derrubada',
  SENHA_TROCADA: 'Senha trocada',
  SENHA_REDEFINIDA: 'Senha redefinida por e-mail',
  PROVEDOR_VINCULADO: 'Google ligado',
  PROVEDOR_DESVINCULADO: 'Google desligado',
  DADOS_EXPORTADOS: 'Dados exportados',
  CONTA_EXCLUIDA: 'Conta excluída',
  PAPEIS_ALTERADOS: 'Papéis alterados',
  CONTA_BLOQUEADA: 'Conta bloqueada',
  CONTA_REATIVADA: 'Conta reativada',
  AUDITORIA_CONSULTADA: 'Auditoria consultada',
}

const short = (id?: string | null) => (id ? id.slice(0, 8) : '—')
const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

export function PeoplePage() {
  const me = useQuery(meQuery)
  if (me.isPending) return <Skeleton lines={6} label="Carregando" />
  const can = (p: string) => me.data?.permissions.includes(p)
  if (!can('usuario:gerenciar') && !can('auditoria:ler')) {
    return (
      <Notice title="Área da administração">
        Sua conta não tem acesso a esta área. <Link to="/">Voltar ao início</Link>
      </Notice>
    )
  }
  return (
    <div className={`${css.page} ${ad.page}`}>
      <h1>Administração</h1>
      <AdminNav />
      {can('usuario:gerenciar') && <Users />}
      {can('auditoria:ler') && <Audit />}
    </div>
  )
}

function Users() {
  const [search, setSearch] = useState('')
  const term = useDeferredValue(search.trim())
  const roles = useQuery({
    queryKey: ['roles'],
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/roles')),
  })
  const users = useInfiniteQuery({
    queryKey: ['users', term],
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page: UserPage) => page.next ?? undefined,
    queryFn: async ({ pageParam }): Promise<UserPage> =>
      unwrap(
        await api.GET('/api/v1/admin/users', {
          params: { query: { search: term || undefined, after: pageParam } },
        }),
      ),
  })
  const rows = users.data?.pages.flatMap((p) => p.users) ?? []
  return (
    <section className={css.section}>
      <h2>Pessoas</h2>
      <label className={css.field}>
        <span>Buscar por nome ou e-mail</span>
        <input
          className={css.secondary}
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      {users.isPending && <Skeleton lines={4} label="Carregando pessoas" />}
      {users.data && rows.length === 0 && <p>Ninguém encontrado com “{term}”.</p>}
      <ul className={css.rows}>
        {rows.map((user) => (
          <UserItem key={user.id} user={user} roles={roles.data?.map((r) => r.id) ?? []} />
        ))}
      </ul>
      {users.hasNextPage && (
        <button
          type="button"
          className={css.secondary}
          onClick={() => users.fetchNextPage()}
          disabled={users.isFetchingNextPage}
        >
          Mostrar mais
        </button>
      )}
    </section>
  )
}

function UserItem({ user, roles }: { user: UserRow; roles: string[] }) {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: ['users'] })
  // A caixa muda no clique; se o servidor recusar, volta ao que era e mostra o motivo.
  const [shown, setShown] = useState(user.roles)
  useEffect(() => setShown(user.roles), [user.roles])
  const setRoles = useMutation({
    mutationFn: async (next: string[]) =>
      unwrap(
        await api.PUT('/api/v1/admin/users/{id}/roles', {
          params: { path: { id: user.id } },
          body: { roles: next },
        }),
      ),
    onMutate: setShown,
    onError: () => setShown(user.roles),
    onSettled: refresh,
  })
  const setStatus = useMutation({
    mutationFn: async (status: 'ATIVA' | 'BLOQUEADA') =>
      unwrap(
        await api.PUT('/api/v1/admin/users/{id}/status', {
          params: { path: { id: user.id } },
          body: { status },
        }),
      ),
    onSuccess: refresh,
  })
  const blocked = user.status === 'BLOQUEADA'
  return (
    <li>
      <span>
        {user.name} {blocked && <span className={css.tag}>bloqueada</span>}
        {!user.verified && <span className={css.tag}>e-mail não confirmado</span>}
        <small>{user.email}</small>
      </span>
      <fieldset className={css.actions} style={{ border: 0, padding: 0, margin: 0 }}>
        <legend className="sr-only">Papéis de {user.name}</legend>
        {roles.map((role) => (
          <label key={role}>
            <input
              type="checkbox"
              checked={shown.includes(role)}
              disabled={setRoles.isPending}
              onChange={(e) =>
                setRoles.mutate(e.target.checked ? [...shown, role] : shown.filter((r) => r !== role))
              }
            />{' '}
            {role.charAt(0) + role.slice(1).toLowerCase()}
          </label>
        ))}
        <button
          type="button"
          className={blocked ? css.secondary : css.danger}
          onClick={() => setStatus.mutate(blocked ? 'ATIVA' : 'BLOQUEADA')}
          disabled={setStatus.isPending}
        >
          {blocked ? 'Reativar' : 'Bloquear'}
        </button>
      </fieldset>
      <FormError message={message(setRoles.error) ?? message(setStatus.error)} />
    </li>
  )
}

function Audit() {
  const audit = useInfiniteQuery({
    queryKey: ['audit'],
    initialPageParam: undefined as number | undefined,
    getNextPageParam: (page: AuditPage) => page.next ?? undefined,
    queryFn: async ({ pageParam }): Promise<AuditPage> =>
      unwrap(await api.GET('/api/v1/admin/audit', { params: { query: { before: pageParam } } })),
  })
  const events = audit.data?.pages.flatMap((p) => p.events) ?? []
  return (
    <section className={css.section}>
      <h2>Auditoria</h2>
      <p>Pessoas aparecem pelo início do identificador. Consultar esta lista também fica registrado.</p>
      {audit.isPending && <Skeleton lines={4} label="Carregando auditoria" />}
      <ul className={css.rows}>
        {events.map((event) => (
          <li key={event.id}>
            <span>
              {ACTIONS[event.action] ?? event.action}
              {!event.ok && <span className={css.tag}>recusado</span>}
              <small>
                {new Date(event.at).toLocaleString('pt-BR')} · quem: {short(event.actorId)} · sobre:{' '}
                {short(event.targetId)}
                {event.detail && ` · ${event.detail}`}
              </small>
            </span>
          </li>
        ))}
      </ul>
      {audit.hasNextPage && (
        <button
          type="button"
          className={css.secondary}
          onClick={() => audit.fetchNextPage()}
          disabled={audit.isFetchingNextPage}
        >
          Mostrar mais
        </button>
      )}
    </section>
  )
}
