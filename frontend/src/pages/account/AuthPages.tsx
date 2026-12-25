import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, type ReactNode, useState } from 'react'
import { ApiError, api, noticeQuery, optionsQuery, unwrap } from '../../api/client'
import { Link, useNavigate, useSearch } from '../../nav'
import { formCss as css, Done, Field, FormError, tokenFromHash } from '../../ui/forms'
import ui from '../../ui/parts.module.css'
import { BodyFigure, ModelCredit } from '../BodyFigure'

const ERRORS: Record<string, string> = {
  EMAIL_JA_CADASTRADO:
    'Já existe uma conta com este e-mail. Entre com a senha e vincule o Google em Minha conta.',
  EMAIL_NAO_VERIFICADO: 'O Google não confirmou este e-mail. Use outro jeito de entrar.',
  CONTA_BLOQUEADA: 'Esta conta está bloqueada. Fale com a administração.',
  CADASTRO_FECHADO: 'O cadastro está fechado no momento.',
  AVISO_NAO_LIDO: 'Para criar a conta, leia o aviso de privacidade e tente de novo.',
  PROVEDOR_FALHOU: 'A entrada pelo Google não terminou. Tente de novo.',
}

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

function useEnter() {
  const client = useQueryClient()
  const navigate = useNavigate()
  return async () => {
    await client.invalidateQueries({ queryKey: ['me'] })
    await navigate({ to: '/' })
  }
}

function GoogleButton() {
  const options = useQuery(optionsQuery)
  const notice = useQuery(noticeQuery)
  if (!options.data?.providers.includes('google') || !notice.data) return null
  return (
    <>
      <p className={css.divider}>ou</p>
      <a
        className={css.secondary}
        href={`/api/v1/auth/oauth2/authorization/google?aviso=${notice.data.version}`}
      >
        Entrar com Google
      </a>
      <p className={css.hint}>
        Ao entrar com Google pela primeira vez, você declara ter lido o{' '}
        <Link to="/privacidade">aviso de privacidade</Link>.
      </p>
    </>
  )
}

/** Entrar e criar conta: no computador, a prancha do lado mostra o que há lá dentro. */
const Door = ({ children }: { children: ReactNode }) => (
  <div className={css.door}>
    <div className={css.page}>{children}</div>
    <div className={css.doorPlate}>
      <BodyFigure />
      <ModelCredit />
    </div>
  </div>
)

export function LoginPage() {
  const { erro } = useSearch('/entrar')
  const enter = useEnter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const login = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/auth/login', { body: { email, password } })),
    onSuccess: enter,
  })
  const submit = (event: FormEvent) => {
    event.preventDefault()
    login.mutate()
  }
  return (
    <Door>
      <header>
        <h1>Entrar</h1>
        <p>Sua conta guarda o que você estudou e quando revisar.</p>
      </header>
      {erro && <FormError message={ERRORS[erro] ?? 'Não foi possível entrar. Tente de novo.'} />}
      <form className={css.form} onSubmit={submit} noValidate>
        <Field
          label="E-mail"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Senha"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <FormError message={message(login.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={login.isPending || !email || !password}>
            {login.isPending ? 'Entrando…' : 'Entrar'}
          </button>
          <Link to="/esqueci-senha">Esqueci a senha</Link>
        </div>
      </form>
      <GoogleButton />
      <p>
        Ainda não tem conta? <Link to="/cadastrar">Criar conta</Link>
      </p>
    </Door>
  )
}

const MIN_PASSWORD = 10

export function RegisterPage() {
  const options = useQuery(optionsQuery)
  const notice = useQuery(noticeQuery)
  const [form, setForm] = useState({ name: '', email: '', password: '' })
  const [read, setRead] = useState(false)
  const [tried, setTried] = useState(false)
  const register = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/auth/register', {
          body: { ...form, noticeVersion: notice.data?.version ?? '' },
        }),
      ),
  })
  const problems = {
    name: form.name.trim() ? undefined : 'Diga como quer ser chamado.',
    email: /^\S+@\S+\.\S+$/.test(form.email) ? undefined : 'Digite um e-mail válido.',
    password: form.password.length >= MIN_PASSWORD ? undefined : `Use pelo menos ${MIN_PASSWORD} caracteres.`,
    read: read ? undefined : 'Marque depois de ler o aviso.',
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTried(true)
    if (Object.values(problems).every((p) => !p)) register.mutate()
  }
  const show = (key: keyof typeof problems) => (tried ? problems[key] : undefined)

  if (register.isSuccess) {
    return (
      <div className={css.page}>
        <Done title="Confira seu e-mail">
          Mandamos um link para {form.email}. Abra o link e digite sua senha para ativar a conta.
        </Done>
      </div>
    )
  }
  return (
    <Door>
      <header>
        <h1>Criar conta</h1>
        <p>Só pedimos o necessário: nome, e-mail e senha.</p>
      </header>
      {options.data && !options.data.registrationOpen && (
        <FormError message="O cadastro com e-mail está fechado no momento." />
      )}
      <form className={css.form} onSubmit={submit} noValidate>
        <Field
          label="Nome"
          autoComplete="name"
          maxLength={80}
          value={form.name}
          error={show('name')}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
        />
        <Field
          label="E-mail"
          type="email"
          autoComplete="email"
          value={form.email}
          error={show('email')}
          onChange={(e) => setForm({ ...form, email: e.target.value })}
        />
        <Field
          label="Senha"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          hint="Pelo menos 10 caracteres. Uma frase que só você conhece funciona bem."
          value={form.password}
          error={show('password')}
          onChange={(e) => setForm({ ...form, password: e.target.value })}
        />
        <div className={css.field}>
          <label>
            <input type="checkbox" checked={read} onChange={(e) => setRead(e.target.checked)} /> Li o{' '}
            <Link to="/privacidade" target="_blank">
              aviso de privacidade
            </Link>
          </label>
          {show('read') && <p className={css.error}>{show('read')}</p>}
        </div>
        <FormError message={message(register.error)} />
        <button type="submit" className={ui.button} disabled={register.isPending}>
          {register.isPending ? 'Criando…' : 'Criar conta'}
        </button>
      </form>
      <GoogleButton />
      <p>
        Já tem conta? <Link to="/entrar">Entrar</Link>
      </p>
    </Door>
  )
}

export function ConfirmEmailPage() {
  const enter = useEnter()
  const [token] = useState(tokenFromHash)
  const [password, setPassword] = useState('')
  const confirm = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/auth/confirm-email', { body: { token, password } })),
    onSuccess: enter,
  })
  return (
    <div className={css.page}>
      <header>
        <h1>Ativar conta</h1>
        <p>Digite a senha que você criou no cadastro. Assim só quem fez a conta consegue ativá-la.</p>
      </header>
      {!token ? (
        <FormError message="Este link está incompleto. Abra de novo o link do e-mail." />
      ) : (
        <form
          className={css.form}
          onSubmit={(e) => {
            e.preventDefault()
            confirm.mutate()
          }}
        >
          <Field
            label="Senha"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <FormError message={message(confirm.error)} />
          <button type="submit" className={ui.button} disabled={confirm.isPending || !password}>
            Ativar e entrar
          </button>
        </form>
      )}
    </div>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const forgot = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/auth/forgot-password', { body: { email } })),
  })
  return (
    <div className={css.page}>
      <header>
        <h1>Esqueci a senha</h1>
        <p>Mandamos um link para você criar outra.</p>
      </header>
      {forgot.isSuccess ? (
        <Done title="Confira seu e-mail">
          Se {email} tiver conta, o link chega em alguns minutos. Ele vale por 1 hora.
        </Done>
      ) : (
        <form
          className={css.form}
          onSubmit={(e) => {
            e.preventDefault()
            forgot.mutate()
          }}
        >
          <Field
            label="E-mail"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <FormError message={message(forgot.error)} />
          <button type="submit" className={ui.button} disabled={forgot.isPending || !email}>
            Enviar link
          </button>
        </form>
      )}
    </div>
  )
}

export function ResetPasswordPage() {
  const [token] = useState(tokenFromHash)
  const [password, setPassword] = useState('')
  const reset = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/auth/reset-password', { body: { token, password } })),
  })
  return (
    <div className={css.page}>
      <header>
        <h1>Criar nova senha</h1>
        <p>Os aparelhos conectados vão sair da conta.</p>
      </header>
      {reset.isSuccess ? (
        <Done title="Senha trocada">
          <Link to="/entrar">Entre com a senha nova</Link>.
        </Done>
      ) : !token ? (
        <FormError message="Este link está incompleto. Abra de novo o link do e-mail." />
      ) : (
        <form
          className={css.form}
          onSubmit={(e) => {
            e.preventDefault()
            reset.mutate()
          }}
        >
          <Field
            label="Senha nova"
            type="password"
            autoComplete="new-password"
            hint="Pelo menos 10 caracteres."
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <FormError message={message(reset.error)} />
          <button type="submit" className={ui.button} disabled={reset.isPending || !password}>
            Trocar senha
          </button>
        </form>
      )}
    </div>
  )
}

export function ConfirmEmailChangePage() {
  const [token] = useState(tokenFromHash)
  const client = useQueryClient()
  const change = useQuery({
    queryKey: ['email-change', token],
    enabled: Boolean(token),
    retry: false,
    staleTime: Number.POSITIVE_INFINITY,
    queryFn: async () => {
      unwrap(await api.POST('/api/v1/auth/confirm-email-change', { body: { token } }))
      await client.invalidateQueries({ queryKey: ['me'] })
      return true
    },
  })
  return (
    <div className={css.page}>
      <h1>Trocar e-mail</h1>
      {!token && <FormError message="Este link está incompleto. Abra de novo o link do e-mail." />}
      {change.isPending && token && <p role="status">Confirmando…</p>}
      {change.error && <FormError message={message(change.error)} />}
      {change.data && <Done title="E-mail trocado">A partir de agora, entre com o endereço novo.</Done>}
    </div>
  )
}

export function PrivacyPage() {
  const notice = useQuery(noticeQuery)
  if (!notice.data)
    return <p role="status">{notice.isError ? 'Não consegui carregar o aviso.' : 'Carregando…'}</p>
  const { version, controller, contact, sections, reviewedByLawyer } = notice.data
  return (
    <article className={`${css.page} ${css.wide}`}>
      <header>
        <h1>Aviso de privacidade</h1>
        <p>Versão de {new Date(`${version}T12:00:00`).toLocaleDateString('pt-BR')}.</p>
      </header>
      {!reviewedByLawyer && (
        <FormError message="Rascunho: este texto ainda não passou por revisão jurídica." />
      )}
      <p>
        Quem decide sobre seus dados (controlador): <strong>{controller || 'a definir'}</strong>. Contato:{' '}
        {contact ? <a href={`mailto:${contact}`}>{contact}</a> : 'a definir'}.
      </p>
      {sections.map((section) => (
        <section key={section.title} className={css.section}>
          <h2>{section.title}</h2>
          <ul className={css.links}>
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
    </article>
  )
}

export const isApiError = (error: unknown, code: string) => error instanceof ApiError && error.code === code
