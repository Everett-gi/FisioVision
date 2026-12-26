import type { QueryClient } from '@tanstack/react-query'
import { type Me, network, setTransport } from '../api/client'
import { prefersLight } from '../lab/stage/light'
import { Engine } from './engine'
import { isApp, startInstall, startWorker } from './install'
import { useOffline } from './status'

let engine: Engine | undefined

/** Liga o app sem internet. Quem nunca baixou não percebe nada: os pedidos seguem direto. */
export function startOffline(client: QueryClient) {
  const refreshed = () => {
    // O cartão, a questão e a etapa que estão na tela não trocam no meio do pensamento da pessoa.
    const inHand = new Set(['study/next', 'quiz/attempt', 'cases/run'])
    void client.invalidateQueries({
      predicate: ({ queryKey }) =>
        ['study', 'quiz', 'cases', 'protocols', 'library'].includes(String(queryKey[0])) &&
        !inHand.has(`${queryKey[0]}/${queryKey[1]}`),
    })
  }
  engine = new Engine(network, refreshed)
  setTransport((request) => (engine as Engine).through(request))
  startInstall()
  engine.freshen(prefersLight)
}

/** Baixa o app para a conta de quem está logado. */
export async function downloadApp(me: Me): Promise<void> {
  await Promise.all([startWorker(), engine?.download(me, prefersLight())])
}

/** No app instalado não há o que perguntar: entrou na conta, baixa. */
export async function downloadIfApp(me: Me): Promise<void> {
  const { ready, download, problem } = useOffline.getState()
  if (isApp() && !ready && download === null && !problem) await downloadApp(me)
}

/** Quantas coisas feitas sem internet ficariam para trás se a pessoa saísse agora. */
export const beforeLeaving = async () => (await engine?.beforeLeaving()) ?? 0

/** Saiu da conta, ou a excluiu: nada dela fica neste aparelho. */
export const forgetDevice = async () => engine?.forget()

export { useOffline } from './status'
