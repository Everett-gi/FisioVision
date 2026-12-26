import { ArrowDownToLine, CloudOff, RefreshCw } from 'lucide-react'
import { useEffect, useRef } from 'react'
import type { Me } from '../api/client'
import { downloadApp, downloadIfApp, useOffline } from '../offline'
import { askInstall, useInstall, wayToInstall } from '../offline/install'
import css from './AppButton.module.css'
import ui from './parts.module.css'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** O aparelho pode estar sem rede, ou com rede e o servidor desligado: para estudar dá no mesmo, mas o aviso não mente. */
const awayTitle = () => (navigator.onLine ? 'O site está fora do ar agora' : 'Você está sem internet')

/**
 * A setinha de baixar o app, à esquerda de "Sair". O mesmo lugar mostra o andamento e avisa quando falta internet. No app
 * instalado, com tudo em dia, não há o que mostrar, e ela some.
 */
export function AppButton({ me }: { me: Me }) {
  const { ready, reachable, pending, download, problem, refused } = useOffline()
  const { app, prompt } = useInstall()
  const panel = useRef<HTMLDialogElement>(null)
  const busy = download !== null

  // No app instalado, entrar na conta já basta para baixar.
  useEffect(() => {
    void downloadIfApp(me)
  }, [me])

  if (app && ready && reachable && pending === 0 && refused === 0 && !busy && !problem) return null

  const away = ready && !reachable
  const sending = ready && reachable && pending > 0
  const label = away
    ? 'Sem internet. Ver o que está guardado neste aparelho'
    : sending
      ? 'Enviando o que você estudou sem internet'
      : busy
        ? `Baixando o app: ${Math.round((download ?? 0) * 100)}%`
        : 'Baixar o app para usar sem internet'

  const press = () => {
    if (away || sending || busy || app || refused > 0) {
      if (app && !ready && !busy) void downloadApp(me)
      panel.current?.showModal()
      return
    }
    // A pergunta do navegador só aparece se vier direto do toque: ela vai antes de tudo.
    const way = wayToInstall(prompt)
    if (way === 'pergunta') void askInstall()
    void downloadApp(me)
    if (way !== 'pergunta') panel.current?.showModal()
  }

  return (
    <>
      <button type="button" className={css.button} aria-label={label} title={label} onClick={press}>
        {busy && (
          <svg className={css.ring} viewBox="0 0 36 36" aria-hidden="true">
            <circle
              cx="18"
              cy="18"
              r="16"
              pathLength="100"
              strokeDasharray={`${(download ?? 0) * 100} 100`}
            />
          </svg>
        )}
        {away ? (
          <CloudOff size={20} aria-hidden="true" />
        ) : sending ? (
          <RefreshCw size={20} aria-hidden="true" />
        ) : (
          <ArrowDownToLine size={20} aria-hidden="true" />
        )}
        {(pending > 0 || refused > 0 || problem) && <span className={css.dot} aria-hidden="true" />}
      </button>
      <span className="sr-only" aria-live="polite">
        {away ? 'Sem internet. O que você estudar fica guardado neste aparelho.' : ''}
      </span>
      <dialog ref={panel} className={css.panel} aria-labelledby="app-titulo">
        <h2 id="app-titulo">{away ? awayTitle() : 'fisionation no seu aparelho'}</h2>
        <State me={me} />
        {!app && !away && <Steps />}
        <form method="dialog">
          <button
            type="submit"
            className={ui.button}
            onClick={() => useOffline.setState({ refused: 0, problem: null })}
          >
            Entendi
          </button>
        </form>
      </dialog>
    </>
  )
}

function State({ me }: { me: Me }) {
  const { ready, reachable, pending, download, problem, refused } = useOffline()
  if (problem) {
    return (
      <>
        <p className={css.problem} role="alert">
          {problem}
        </p>
        <button type="button" className={css.again} onClick={() => void downloadApp(me)}>
          Tentar de novo
        </button>
      </>
    )
  }
  return (
    <>
      {download !== null && (
        <p>
          <progress max={1} value={download} aria-label="Baixando" /> {Math.round(download * 100)}%. Fichas,
          cartões, questões, casos e o laboratório 3D, uns 20 MB.
        </p>
      )}
      {ready && download === null && reachable && pending === 0 && (
        <p>Pronto: dá para estudar sem internet neste aparelho.</p>
      )}
      {ready && !reachable && (
        <p>
          Pode estudar normalmente. O que você fizer fica guardado aqui, protegido, e vai sozinho para a sua
          conta quando a conexão voltar.
        </p>
      )}
      {pending > 0 && <p>{plural(pending, 'coisa espera', 'coisas esperam')} a internet para ser enviada.</p>}
      {refused > 0 && (
        <p className={css.problem}>
          {plural(refused, 'coisa feita', 'coisas feitas')} sem internet não{' '}
          {refused === 1 ? 'pôde' : 'puderam'} ser gravada. O conteúdo pode ter mudado nesse meio-tempo.
        </p>
      )}
    </>
  )
}

/** Navegador que não tem pergunta pronta: o caminho até o ícone. */
function Steps() {
  const { prompt } = useInstall()
  const way = wayToInstall(prompt)
  if (way === 'pergunta') return null
  return (
    <>
      <p>Para abrir por um ícone, como os outros apps:</p>
      {way === 'iphone' ? (
        <ol>
          <li>Abra este site no Safari.</li>
          <li>Toque em Compartilhar, o quadrado com a seta para cima.</li>
          <li>Toque em “Adicionar à Tela de Início”.</li>
          <li>Abra pelo ícone novo e entre na conta uma vez, com internet.</li>
        </ol>
      ) : (
        <ol>
          <li>Abra o menu do navegador.</li>
          <li>Escolha “Instalar app” ou “Adicionar à tela inicial”.</li>
        </ol>
      )}
    </>
  )
}
