import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'
import { type FormEvent, type ReactNode, useState } from 'react'
import { api, forgetAccount, type Me, meQuery, unwrap } from '../../api/client'
import { formCss as css, Done, Field, FormError } from '../../ui/forms'
import { Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

const LINK_RESULT: Record<string, string> = {
  PROVEDOR_EM_USO: 'Esta conta Google já está ligada a outra conta do FisioVision.',
  PROVEDOR_FALHOU: 'O Google não concluiu a ligação. Tente de novo.',
}

export function AccountPage() {
  const me = useQuery(meQuery)
  const { vinculado, erro } = useSearch({ from: '/conta' })
  if (me.isPending) return <Skeleton lines={8} label="Carregando sua conta" />
  if (!me.data) {
    return (
      <div className={css.page}>
        <h1>Minha conta</h1>
        <p>
          <Link to="/entrar">Entre</Link> para ver sua conta.
        </p>
      </div>
    )
  }
  return (
    <div className={`${css.page} ${css.wide}`}>
      <header>
        <h1>Minha conta</h1>
        <p>{me.data.email}</p>
      </header>
      {vinculado && <Done title="Google ligado">Agora você também entra com o Google.</Done>}
      {erro && <FormError message={LINK_RESULT[erro] ?? 'A ligação com o Google não deu certo.'} />}
      <Profile me={me.data} />
      <Password me={me.data} />
      <Email me={me.data} />
      <Devices />
      <Providers me={me.data} />
      <YourData me={me.data} />
    </div>
  )
}

function Section({ title, intro, children }: { title: string; intro?: string; children: ReactNode }) {
  return (
    <section className={css.section}>
      <h2>{title}</h2>
      {intro && <p>{intro}</p>}
      {children}
    </section>
  )
}

/** Conta com senha confirma pela senha. Conta só com Google confirma por ter entrado há pouco. */
function Confirm({ me, value, onChange }: { me: Me; value: string; onChange: (v: string) => void }) {
  if (!me.hasPassword) return <p className={css.hint}>Se pedir, saia e entre de novo com o Google antes.</p>
  return (
    <Field
      label="Sua senha atual"
      type="password"
      autoComplete="current-password"
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

function Profile({ me }: { me: Me }) {
  const client = useQueryClient()
  const [name, setName] = useState(me.name)
  const [timezone, setTimezone] = useState(me.timezone)
  const save = useMutation({
    mutationFn: async () => unwrap(await api.PUT('/api/v1/me/profile', { body: { name, timezone } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }),
  })
  const zones = Intl.supportedValuesOf('timeZone').filter(
    (z) => z.startsWith('America/') || z === me.timezone,
  )
  return (
    <Section title="Perfil" intro="O fuso decide a hora em que seu dia de estudo vira.">
      <form
        className={css.form}
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Nome" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} />
        <div className={css.field}>
          <label htmlFor="fuso">Fuso horário</label>
          <select
            id="fuso"
            className={css.secondary}
            value={timezone}
            onChange={(e) => setTimezone(e.target.value)}
          >
            {zones.map((zone) => (
              <option key={zone}>{zone}</option>
            ))}
          </select>
        </div>
        <FormError message={message(save.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={save.isPending || !name.trim()}>
            Salvar
          </button>
          {save.isSuccess && <span role="status">Salvo.</span>}
        </div>
      </form>
    </Section>
  )
}

function Password({ me }: { me: Me }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const change = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/me/password', { body: { current: current || undefined, new: next } })),
    onSuccess: () => {
      setCurrent('')
      setNext('')
    },
  })
  return (
    <Section
      title={me.hasPassword ? 'Senha' : 'Criar senha'}
      intro="Os outros aparelhos saem da conta quando a senha muda."
    >
      <form
        className={css.form}
        onSubmit={(e) => {
          e.preventDefault()
          change.mutate()
        }}
      >
        <Confirm me={me} value={current} onChange={setCurrent} />
        <Field
          label="Senha nova"
          type="password"
          autoComplete="new-password"
          hint="Pelo menos 10 caracteres."
          value={next}
          onChange={(e) => setNext(e.target.value)}
        />
        <FormError message={message(change.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={change.isPending || !next}>
            Trocar senha
          </button>
          {change.isSuccess && <span role="status">Senha trocada.</span>}
        </div>
      </form>
    </Section>
  )
}

function Email({ me }: { me: Me }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const change = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/me/email', { body: { email, password: password || undefined } })),
  })
  if (change.isSuccess) {
    return (
      <Section title="E-mail">
        <Done title="Confira a caixa nova">
          A troca vale depois que você abrir o link enviado para {email}.
        </Done>
      </Section>
    )
  }
  return (
    <Section title="E-mail" intro="O endereço novo só vale depois de confirmado por lá.">
      <form
        className={css.form}
        onSubmit={(e) => {
          e.preventDefault()
          change.mutate()
        }}
      >
        <Field
          label="E-mail novo"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Confirm me={me} value={password} onChange={setPassword} />
        <FormError message={message(change.error)} />
        <button type="submit" className={ui.button} disabled={change.isPending || !email}>
          Trocar e-mail
        </button>
      </form>
    </Section>
  )
}

function Devices() {
  const client = useQueryClient()
  const sessions = useQuery({
    queryKey: ['sessions'],
    queryFn: async () => unwrap(await api.GET('/api/v1/me/sessions')),
  })
  const close = useMutation({
    mutationFn: async (id: string) =>
      unwrap(await api.DELETE('/api/v1/me/sessions/{id}', { params: { path: { id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: ['sessions'] }),
  })
  const when = (iso: string) =>
    new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
  return (
    <Section
      title="Aparelhos conectados"
      intro="Saia de um aparelho que você não reconhece ou que não usa mais."
    >
      {sessions.isPending && <Skeleton lines={2} label="Carregando aparelhos" />}
      <ul className={css.rows}>
        {sessions.data?.map((s) => (
          <li key={s.id}>
            <span>
              {s.device} {s.current && <span className={css.tag}>este aparelho</span>}
              <small>Último uso em {when(s.lastUsedAt)}</small>
            </span>
            {!s.current && (
              <button
                type="button"
                className={css.secondary}
                onClick={() => close.mutate(s.id)}
                disabled={close.isPending}
              >
                Desconectar
              </button>
            )}
          </li>
        ))}
      </ul>
      <FormError message={message(close.error)} />
    </Section>
  )
}

function Providers({ me }: { me: Me }) {
  const client = useQueryClient()
  const [password, setPassword] = useState('')
  const linked = me.providers.includes('google')
  const link = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/me/providers/{provider}/link', {
          params: { path: { provider: 'google' } },
          body: { password: password || undefined },
        }),
      ),
    onSuccess: ({ redirect }) => window.location.assign(redirect),
  })
  const unlink = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/me/providers/{provider}/unlink', {
          params: { path: { provider: 'google' } },
          body: { password: password || undefined },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['me'] }),
  })
  return (
    <Section
      title="Entrar com Google"
      intro={
        linked
          ? 'Sua conta Google está ligada a esta conta.'
          : 'Ligue sua conta Google para entrar sem digitar senha.'
      }
    >
      <Confirm me={me} value={password} onChange={setPassword} />
      <FormError message={message(link.error) ?? message(unlink.error)} />
      <div className={css.actions}>
        {linked ? (
          <button
            type="button"
            className={css.secondary}
            onClick={() => unlink.mutate()}
            disabled={unlink.isPending}
          >
            Desligar Google
          </button>
        ) : (
          <button
            type="button"
            className={css.secondary}
            onClick={() => link.mutate()}
            disabled={link.isPending}
          >
            Ligar Google
          </button>
        )}
      </div>
    </Section>
  )
}

function YourData({ me }: { me: Me }) {
  const client = useQueryClient()
  const navigate = useNavigate()
  const [password, setPassword] = useState('')
  const [sure, setSure] = useState('')
  const download = useMutation({
    mutationFn: async () => {
      const data = unwrap(await api.POST('/api/v1/me/export', { body: { password: password || undefined } }))
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
      Object.assign(document.createElement('a'), {
        href: url,
        download: 'fisiovision-meus-dados.json',
      }).click()
      URL.revokeObjectURL(url)
    },
  })
  const remove = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/me/delete', { body: { password: password || undefined } })),
    onSuccess: async () => {
      forgetAccount(client)
      await navigate({ to: '/', search: {} })
    },
  })
  return (
    <Section
      title="Seus dados"
      intro="Baixe uma cópia de tudo o que guardamos sobre você, ou exclua a conta. A exclusão apaga conta, progresso e aparelhos na hora. Cópias de segurança somem em até 14 dias."
    >
      <Confirm me={me} value={password} onChange={setPassword} />
      <FormError message={message(download.error)} />
      <div className={css.actions}>
        <button
          type="button"
          className={css.secondary}
          onClick={() => download.mutate()}
          disabled={download.isPending}
        >
          Baixar meus dados
        </button>
      </div>
      <Field
        label='Para excluir, digite "excluir minha conta"'
        value={sure}
        onChange={(e) => setSure(e.target.value)}
        autoComplete="off"
      />
      <FormError message={message(remove.error)} />
      <div className={css.actions}>
        <button
          type="button"
          className={css.danger}
          onClick={() => remove.mutate()}
          disabled={remove.isPending || sure.trim().toLowerCase() !== 'excluir minha conta'}
        >
          Excluir conta para sempre
        </button>
      </div>
    </Section>
  )
}
