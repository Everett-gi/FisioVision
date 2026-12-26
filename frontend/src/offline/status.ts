import { create } from 'zustand'

/** O que a tela mostra sobre o app sem internet. Quem muda é o motor, em `engine.ts`. */
export interface OfflineStatus {
  /** Esta conta tem cofre neste aparelho. */
  installed: boolean
  /** O conteúdo e o progresso já estão guardados: dá para ficar sem internet. */
  ready: boolean
  /** O servidor respondeu da última vez. */
  reachable: boolean
  /** Coisas feitas aqui que o servidor ainda não tem. */
  pending: number
  /** De 0 a 1 enquanto baixa. */
  download: number | null
  /** O que deu errado ao baixar, em palavras. */
  problem: string | null
  /** O servidor recusou coisas feitas sem internet, e elas não valeram. */
  refused: number
}

export const EMPTY: OfflineStatus = {
  installed: false,
  ready: false,
  reachable: true,
  pending: 0,
  download: null,
  problem: null,
  refused: 0,
}

export const useOffline = create<OfflineStatus>()(() => EMPTY)
