/** O que guarda um trecho: o texto, um pouco do que vem antes e depois, e a posição no texto da página. */
export interface Anchor {
  quote?: string | null
  prefix?: string | null
  suffix?: string | null
  startOffset?: number | null
  endOffset?: number | null
}

export const CONTEXT = 32

/** Citação e contexto de um trecho do texto da página, para guardar junto com a posição. */
export function capture(text: string, start: number, end: number) {
  return {
    quote: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - CONTEXT), start),
    suffix: text.slice(end, end + CONTEXT),
    startOffset: start,
    endOffset: end,
  }
}

/**
 * Acha o trecho no texto da página. Primeiro na posição guardada; se o texto mudou de lugar (outra versão
 * do leitor de PDF), procura a citação e escolhe a ocorrência cujo contexto bate; empate fica com a mais
 * perto da posição antiga. Sem a citação no texto, devolve nulo: a tela avisa em vez de marcar errado.
 */
export function locate(text: string, anchor: Anchor): { start: number; end: number } | null {
  const quote = anchor.quote
  if (!quote) return null
  const at = anchor.startOffset ?? -1
  if (at >= 0 && text.slice(at, at + quote.length) === quote) return { start: at, end: at + quote.length }
  const hits: number[] = []
  for (let i = text.indexOf(quote); i >= 0; i = text.indexOf(quote, i + 1)) hits.push(i)
  if (hits.length === 0) return null
  const score = (i: number) => {
    let points = 0
    if (anchor.prefix && text.slice(Math.max(0, i - anchor.prefix.length), i) === anchor.prefix) points += 2
    if (
      anchor.suffix &&
      text.slice(i + quote.length, i + quote.length + anchor.suffix.length) === anchor.suffix
    ) {
      points += 2
    }
    return points - (at >= 0 ? Math.abs(i - at) / (text.length + 1) : 0)
  }
  const best = hits.reduce((a, b) => (score(b) > score(a) ? b : a))
  return { start: best, end: best + quote.length }
}
