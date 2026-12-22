import { useSyncExternalStore } from 'react'

/*
 * Tema claro ou escuro. Sem escolha, vale o do aparelho. As cores usam light-dark(), então basta dizer
 * ao documento qual dos dois é o da vez.
 */
type Theme = 'light' | 'dark'
const KEY = 'tema'
const changed = new EventTarget()
const system = () => matchMedia('(prefers-color-scheme: dark)')

const chosen = (): Theme | null => {
  const value = localStorage.getItem(KEY)
  return value === 'light' || value === 'dark' ? value : null
}

export function applyTheme() {
  document.documentElement.style.colorScheme = chosen() ?? ''
}

const isDark = () => (chosen() ?? (system().matches ? 'dark' : 'light')) === 'dark'

function subscribe(listener: () => void) {
  const media = system()
  media.addEventListener('change', listener)
  changed.addEventListener('change', listener)
  return () => {
    media.removeEventListener('change', listener)
    changed.removeEventListener('change', listener)
  }
}

export function useTheme() {
  const dark = useSyncExternalStore(subscribe, isDark)
  return {
    dark,
    toggle: () => {
      localStorage.setItem(KEY, dark ? 'light' : 'dark')
      applyTheme()
      changed.dispatchEvent(new Event('change'))
    },
  }
}
