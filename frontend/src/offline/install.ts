import { create } from 'zustand'

/*
 * Instalar o app. Quem instala é o navegador: vira um ícone, abre em janela própria e se atualiza com o site, sem loja,
 * sem "fontes desconhecidas" e sem arquivo solto por aí. Cada navegador tem o seu caminho.
 */
interface InstallPrompt extends Event {
  prompt: () => Promise<{ outcome: 'accepted' | 'dismissed' }>
}

interface InstallState {
  /** O navegador tem uma pergunta pronta para mostrar. */
  prompt: InstallPrompt | null
  app: boolean
}

/** Aberto como app instalado, e não numa aba. */
export const isApp = () =>
  matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true

export const useInstall = create<InstallState>()(() => ({ prompt: null, app: false }))

export type Way = 'pergunta' | 'iphone' | 'menu'

/** Como se instala neste navegador. */
export function wayToInstall(prompt: InstallPrompt | null): Way {
  if (prompt) return 'pergunta'
  // O iPad se apresenta como Mac, mas tem toque.
  const apple =
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.userAgent.includes('Mac OS X') && navigator.maxTouchPoints > 1)
  return apple ? 'iphone' : 'menu'
}

export function startInstall() {
  useInstall.setState({ app: isApp() })
  addEventListener('beforeinstallprompt', (event) => {
    // O convite é a setinha; a barra automática do navegador não aparece.
    event.preventDefault()
    useInstall.setState({ prompt: event as InstallPrompt })
  })
  addEventListener('appinstalled', () => useInstall.setState({ prompt: null }))
  matchMedia('(display-mode: standalone)').addEventListener('change', () =>
    useInstall.setState({ app: isApp() }),
  )
  // Quem já baixou, ou abriu o app, segue com as telas guardadas. Visitante comum não ganha nada no aparelho.
  void navigator.serviceWorker?.getRegistration().then((known) => {
    if (known || isApp()) void startWorker()
  })
}

/** Mostra a pergunta do navegador. Precisa vir direto do toque da pessoa. */
export async function askInstall() {
  const { prompt } = useInstall.getState()
  if (!prompt) return
  // A mesma pergunta não se mostra duas vezes.
  useInstall.setState({ prompt: null })
  await prompt.prompt()
}

/** O guardião das telas (`sw.ts`): com ele, o app abre sem internet. Em desenvolvimento não existe. */
export async function startWorker() {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return
  await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' })
  await navigator.serviceWorker.ready
}
