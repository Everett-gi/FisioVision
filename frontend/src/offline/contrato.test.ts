import { expect, it } from 'vitest'
import source from './contrato.json?raw'
import { dayOf, startOf } from './days'
import { normalize } from './quiz'
import { draw, hashCode, order, shuffledLike } from './spread'

/*
 * Contas que o aparelho e o servidor fazem cada um do seu lado e que precisam dar o mesmo. O servidor confere o mesmo
 * arquivo em `OfflineContractTest`. Mudou uma conta de um lado? O teste do outro cai.
 */
const contract = JSON.parse(source)

it('o sorteio e a ordem dos cartões são os do servidor', async () => {
  for (const c of contract.sorteios) {
    expect(await draw(c.pessoa, c.cartao, c.revisao, c.posicao)).toBe(c.sorteio)
    expect(String(await order(c.pessoa, c.cartao))).toBe(c.ordem)
  }
})

it('as opções de um caso ficam na mesma ordem', () => {
  for (const c of contract.opcoes) expect(shuffledLike(c.opcoes, hashCode(c.semente))).toEqual(c.mostradas)
})

it('o dia de estudo vira na mesma hora', () => {
  for (const c of contract.dias) {
    expect(dayOf(Date.parse(c.em), c.fuso)).toBe(c.dia)
    expect(new Date(startOf(c.dia, c.fuso)).toISOString()).toBe(c.comeco)
  }
})

it('a resposta curta é comparada do mesmo jeito', () => {
  for (const c of contract.textos) expect(normalize(c.texto)).toBe(c.comparado)
})
