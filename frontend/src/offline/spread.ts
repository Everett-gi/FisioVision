/*
 * Sorteios que precisam dar o mesmo resultado no aparelho e no servidor: `draw` e `order` de `StudyService.kt`, e a ordem
 * das opções de um caso, de `CaseRuns.kt`. Nada aqui protege segredo.
 */
const encoder = new TextEncoder()

async function first64(text: string): Promise<DataView> {
  return new DataView(await crypto.subtle.digest('SHA-256', encoder.encode(text)))
}

/** Número em [0, 1) que espalha os intervalos longos. */
export async function draw(userId: string, cardId: string, revision: number, ordinal: number) {
  const hash = await first64(`${userId}|${cardId}|${revision}|${ordinal}`)
  return Number(hash.getBigUint64(0) >> 11n) / 2 ** 53
}

/** Ordem dos cartões novos: estável para cada pessoa, e espalhada. */
export const order = async (userId: string, cardId: string) =>
  (await first64(`${userId}|${cardId}`)).getBigInt64(0)

/** `String.hashCode` do Java. */
export function hashCode(text: string): number {
  let hash = 0
  for (let i = 0; i < text.length; i++) hash = (Math.imul(hash, 31) + text.charCodeAt(i)) | 0
  return hash
}

/** `Random(seed)` do Kotlin (XorWow), só com o que `shuffled` usa. */
function random(seed: number) {
  let x = seed | 0
  let y = seed >> 31
  let z = 0
  let w = 0
  let v = ~x
  let addend = (x << 10) ^ (y >>> 4)
  const next = () => {
    let t = x
    t ^= t >>> 2
    x = y
    y = z
    z = w
    w = v
    t = t ^ (t << 1) ^ v ^ (v << 4)
    v = t
    addend = (addend + 362437) | 0
    return (t + addend) | 0
  }
  for (let i = 0; i < 64; i++) next()
  return (until: number) => {
    if ((until & -until) === until) {
      const bits = 31 - Math.clz32(until)
      return bits === 0 ? next() & 0 : next() >>> (32 - bits)
    }
    for (;;) {
      const bits = next() >>> 1
      const value = bits % until
      if (((bits - value + (until - 1)) | 0) >= 0) return value
    }
  }
}

/** `list.shuffled(Random(seed))` do Kotlin. */
export function shuffledLike<T>(list: readonly T[], seed: number): T[] {
  const result = [...list]
  const pick = random(seed)
  for (let i = result.length - 1; i > 0; i--) {
    const j = pick(i + 1)
    const swap = result[j] as T
    result[j] = result[i] as T
    result[i] = swap
  }
  return result
}

/** Embaralha de verdade, com o sorteio do navegador. */
export function shuffled<T>(list: readonly T[]): T[] {
  const result = [...list]
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(((crypto.getRandomValues(new Uint32Array(1))[0] ?? 0) / 2 ** 32) * (i + 1))
    const swap = result[j] as T
    result[j] = result[i] as T
    result[i] = swap
  }
  return result
}
