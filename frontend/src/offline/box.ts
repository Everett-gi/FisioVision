/*
 * Cifra do que fica guardado no aparelho (ADR-0021): AES-256-GCM, com um número novo a cada gravação. O lugar de cada
 * caixa entra na conta como dado associado: trocar duas caixas de lugar, ou pôr a de uma pessoa na conta de outra, faz a
 * abertura falhar em vez de mostrar o dado errado.
 */

/** Uma caixa fechada, como vai para o IndexedDB. */
export interface Box {
  v: 1
  iv: Uint8Array<ArrayBuffer>
  data: ArrayBuffer
}

/** A chave nasce no navegador e não pode ser lida nem copiada pelo código da página, só usada. */
export const createKey = () =>
  crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])

const settings = (iv: Uint8Array<ArrayBuffer>, place: string) => ({
  name: 'AES-GCM',
  iv,
  additionalData: new TextEncoder().encode(`fisionation|1|${place}`),
})

export async function sealBytes(key: CryptoKey, place: string, bytes: BufferSource): Promise<Box> {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  return { v: 1, iv, data: await crypto.subtle.encrypt(settings(iv, place), key, bytes) }
}

export const openBytes = (key: CryptoKey, place: string, box: Box): Promise<ArrayBuffer> =>
  crypto.subtle.decrypt(settings(box.iv, place), key, box.data)

const through = (bytes: BufferSource, stream: CompressionStream | DecompressionStream) =>
  new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()

/** Comprime antes de cifrar: o texto das fichas cai para um quinto do tamanho. */
export async function seal(key: CryptoKey, place: string, value: unknown): Promise<Box> {
  const plain = new TextEncoder().encode(JSON.stringify(value))
  return sealBytes(key, place, await through(plain, new CompressionStream('gzip')))
}

export async function open<T>(key: CryptoKey, place: string, box: Box): Promise<T> {
  const bytes = await openBytes(key, place, box)
  return JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('gzip')))) as T
}
