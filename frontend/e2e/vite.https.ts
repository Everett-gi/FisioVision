import { readFileSync } from 'node:fs'
import base from '../vite.config'

const file = (name: string) => readFileSync(new URL(`certificado/${name}`, import.meta.url))

/** O preview com HTTPS: o Safari só aceita os cookies da sessão em endereço seguro, até em localhost. */
export default {
  ...base,
  preview: { ...base.preview, https: { key: file('chave.pem'), cert: file('certificado.pem') } },
}
