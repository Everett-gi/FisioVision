import { Eye, EyeOff } from 'lucide-react'
import { type InputHTMLAttributes, type ReactNode, useId, useState } from 'react'
import css from './forms.module.css'

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string
  hint?: ReactNode
  error?: string
}

/** Rótulo, dica e erro sempre ligados ao campo, para o leitor de tela ler junto. */
export function Field({ label, hint, error, type = 'text', ...input }: FieldProps) {
  const id = useId()
  const [visible, setVisible] = useState(false)
  const password = type === 'password'
  const described = [hint && `${id}-dica`, error && `${id}-erro`].filter(Boolean).join(' ') || undefined
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      <div className={css.control}>
        <input
          id={id}
          type={password && visible ? 'text' : type}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          {...input}
        />
        {password && (
          <button
            type="button"
            className={css.reveal}
            onClick={() => setVisible((v) => !v)}
            aria-label={visible ? 'Esconder senha' : 'Mostrar senha'}
            aria-pressed={visible}
          >
            {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
          </button>
        )}
      </div>
      {hint && (
        <p id={`${id}-dica`} className={css.hint}>
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-erro`} className={css.error}>
          {error}
        </p>
      )}
    </div>
  )
}

/** Erro do formulário inteiro: aparece em cima do botão e é anunciado. */
export function FormError({ message }: { message?: string }) {
  return (
    <p className={css.formError} role="alert">
      {message}
    </p>
  )
}

export function Done({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={css.done} role="status">
      <h2>{title}</h2>
      <p>{children}</p>
    </div>
  )
}

export const formCss = css

/** Token dos links de e-mail: vem depois do #, e sai da barra de endereço assim que é lido. */
export function tokenFromHash(): string {
  const token = window.location.hash.slice(1)
  if (token) history.replaceState(null, '', window.location.pathname)
  return token
}
