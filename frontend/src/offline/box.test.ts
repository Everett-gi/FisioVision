import { describe, expect, it } from 'vitest'
import { createKey, open, seal } from './box'

const place = 'pessoa-1/progresso'
const secret = { nome: 'Ana', notas: ['não era para ler isto'] }

const text = (bytes: ArrayBuffer | Uint8Array<ArrayBuffer>) => new TextDecoder('latin1').decode(bytes)

describe('cifra do aparelho', () => {
  it('guarda e devolve, e nada do texto aparece na caixa', async () => {
    const key = await createKey()
    const box = await seal(key, place, secret)
    expect(await open(key, place, box)).toEqual(secret)
    expect(text(box.data)).not.toContain('Ana')
    expect(box.iv).toHaveLength(12)
  })

  it('a mesma coisa guardada duas vezes não se parece', async () => {
    const key = await createKey()
    const [a, b] = await Promise.all([seal(key, place, secret), seal(key, place, secret)])
    expect(text(a.iv)).not.toBe(text(b.iv))
    expect(text(a.data)).not.toBe(text(b.data))
  })

  it('a chave é usada, mas não sai do navegador', async () => {
    const key = await createKey()
    expect(key.extractable).toBe(false)
    expect(key.algorithm).toMatchObject({ name: 'AES-GCM', length: 256 })
    await expect(crypto.subtle.exportKey('raw', key)).rejects.toThrow()
    await expect(crypto.subtle.exportKey('jwk', key)).rejects.toThrow()
  })

  it('um bit trocado, outra chave, outro lugar ou outra pessoa: não abre', async () => {
    const key = await createKey()
    const box = await seal(key, place, secret)
    const touched = new Uint8Array(box.data.slice(0))
    touched[3] = (touched[3] ?? 0) ^ 1
    await expect(open(key, place, { ...box, data: touched.buffer })).rejects.toThrow()
    await expect(open(await createKey(), place, box)).rejects.toThrow()
    await expect(open(key, 'pessoa-1/fila/x', box)).rejects.toThrow()
    await expect(open(key, 'pessoa-2/progresso', box)).rejects.toThrow()
  })
})
