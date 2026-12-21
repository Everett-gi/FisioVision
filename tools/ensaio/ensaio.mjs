// Ensaio de operação com o servidor de verdade (jar, SQLite cifrado), numa pasta temporária:
//   1. leva o banco do computador de desenvolvimento para produção, com troca de chave;
//   2. faz backup, destrói banco e arquivos, restaura pelos passos de docs/OPERATIONS.md e confere;
//   3. mede a resposta com alunos simulados estudando ao mesmo tempo.
//
// Uso: cd backend && ./gradlew bootJar && cd .. && node tools/ensaio/ensaio.mjs [--alunos 50,200] [--segundos 20]
// JAVA aponta para o JDK 25. NUCLEOS limita o processador do servidor (padrão 2; só no Windows).
// MEMORIA é o teto do Java em MB (padrão 512).
// Todo texto criado aqui é de teste. Nada toca em data/.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import { cp, mkdir, mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../../', import.meta.url))
const jar = join(root, 'backend/build/libs/fisiovision.jar')
const java = process.env.JAVA ?? 'java'
const cores = Number(process.env.NUCLEOS ?? 2)
const heap = Number(process.env.MEMORIA ?? 512)
const option = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`)
  return at > 0 ? process.argv[at + 1] : fallback
}
const crowds = option('alunos', '50,200').split(',').map(Number)
const seconds = Number(option('segundos', '20'))
const PORT = 18_080
const BASE = `http://localhost:${PORT}`
const DEV_KEY = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f'
const PASSWORD = 'frase comprida do ensaio geral'
const CSRF = '__Host-XSRF-TOKEN'

const work = await mkdtemp(join(tmpdir(), 'fisiovision-ensaio-'))
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const ok = (condition, text) => {
  if (!condition) throw new Error(`FALHOU: ${text}`)
  console.log(`  certo: ${text}`)
}

let server
async function start(place, env) {
  const dir = join(work, place)
  await mkdir(dir, { recursive: true })
  const log = []
  const began = performance.now()
  server = spawn(java, [`-Xmx${heap}m`, `-XX:ActiveProcessorCount=${cores}`, '--enable-native-access=ALL-UNNAMED', '-jar', jar], {
    cwd: dir,
    env: {
      ...process.env,
      SERVER_PORT: String(PORT),
      FISIOVISION_CONTENT_DIR: join(root, 'content'),
      FISIOVISION_CONTENTDIR: join(root, 'content'),
      FISIOVISION_MEDIADIR: join(dir, 'media'),
      FISIOVISION_DATABASE_PATH: join(dir, 'db/fisiovision.db'),
      FISIOVISION_BACKUP_DIR: join(dir, 'backups'),
      FISIOVISION_IDENTITY_MAILOUTBOX: join(dir, 'correio'),
      ...env,
    },
  })
  server.stdout.on('data', (chunk) => log.push(chunk.toString()))
  server.stderr.on('data', (chunk) => log.push(chunk.toString()))
  // Processador limitado de verdade, para parecer um servidor pequeno.
  if (process.platform === 'win32') {
    const mask = 2 ** cores - 1
    spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${server.pid}).ProcessorAffinity = ${mask}`])
  }
  for (;;) {
    if (server.exitCode !== null) throw new Error(`O servidor não subiu:\n${log.join('').slice(-3000)}`)
    const up = await fetch(`${BASE}/actuator/health/readiness`).then((r) => r.ok, () => false)
    if (up) break
    await pause(200)
  }
  return { dir, log, ms: Math.round(performance.now() - began) }
}

/** Derruba sem aviso, como uma queda de energia: o WAL fica no disco. */
async function kill() {
  const gone = new Promise((resolve) => server.once('exit', resolve))
  server.kill('SIGKILL')
  await gone
}

/** Um navegador mínimo: guarda cookies e devolve o token CSRF. O endereço é o que o Caddy informaria. */
class Browser {
  cookies = new Map([[CSRF, randomUUID()]])
  constructor(address) {
    this.address = address ?? `10.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`
  }
  async send(method, path, body, headers = {}) {
    const form = body instanceof FormData
    const response = await fetch(BASE + path, {
      method,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        'x-xsrf-token': this.cookies.get(CSRF),
        'x-forwarded-for': this.address,
        'x-forwarded-proto': 'https',
        ...(body && !form ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body ? (form ? body : JSON.stringify(body)) : undefined,
    })
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';')
      const cut = pair.indexOf('=')
      if (pair.slice(cut + 1)) this.cookies.set(pair.slice(0, cut), pair.slice(cut + 1))
    }
    return response
  }
  async json(method, path, body) {
    const response = await this.send(method, path, body)
    const text = await response.text()
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${text.slice(0, 300)}`)
    return text ? JSON.parse(text) : null
  }
  login = (email, password) => this.send('POST', '/api/v1/auth/login', { email, password })
}

async function register(place, email, name) {
  const browser = new Browser()
  const { version } = await browser.json('GET', '/api/v1/auth/privacy-notice')
  await browser.json('POST', '/api/v1/auth/register', { name, email, password: PASSWORD, noticeVersion: version })
  for (let i = 0; i < 100; i++) {
    for (const file of await readdir(join(place, 'correio')).catch(() => [])) {
      // Outro cadastro ao mesmo tempo pode ter lido e apagado este arquivo.
      const text = await readFile(join(place, 'correio', file), 'utf8').catch(() => '')
      if (!text.startsWith(`Para: ${email}\n`)) continue
      const token = /#([A-Za-z0-9_-]{20,})/.exec(text)[1]
      await rm(join(place, 'correio', file))
      await browser.json('POST', '/api/v1/auth/confirm-email', { token, password: PASSWORD })
      return browser
    }
    await pause(50)
  }
  throw new Error(`Sem e-mail para ${email}`)
}

function pdf(text) {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length + 28} >>\nstream\nBT /F1 14 Tf 60 760 Td (${text}) Tj ET\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets = objects.map((object, i) => {
    const offset = body.length
    body += `${i + 1} 0 obj\n${object}\nendobj\n`
    return offset
  })
  const xref = body.length
  body += `xref\n0 6\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`
  return Buffer.from(`${body}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1')
}

async function publishMap(owner, title) {
  const { id } = await owner.json('POST', '/api/v1/admin/diagrams', { kind: 'MAPA', title })
  const body = { root: 'a', nodes: [{ id: 'a', label: 'conceito de teste' }], edges: [], events: [] }
  await owner.json('PUT', `/api/v1/admin/diagrams/${id}/draft`, { title, body })
  await owner.json('POST', `/api/v1/admin/diagrams/${id}/publish`)
  return id
}

/** 60 fichas de teste viram 240 cartões, o tamanho que se espera do conteúdo. */
async function fillCards(owner) {
  const { concepts } = await owner.json('GET', '/api/v1/anatomy/catalog')
  const muscles = concepts.filter((c) => c.id.startsWith('muscles--')).slice(0, 60)
  const fields = ['origem', 'insercao', 'acao', 'inervacao']
  for (const [i, concept] of muscles.entries()) {
    const { id } = await owner.json('POST', '/api/v1/admin/content/fichas', { conceptId: concept.id })
    await owner.json('PUT', `/api/v1/admin/content/items/${id}/draft`, {
      fields: Object.fromEntries(fields.map((f) => [f, `DEMO ${f} número ${i} do ensaio`])),
      references: fields.map((field) => ({ field, sourceId: 'demo-ensaio', pageStart: 3, pageEnd: 3 })),
    })
    await owner.json('POST', `/api/v1/admin/content/items/${id}/publish`, { contentChange: false })
  }
  await owner.json('POST', '/api/v1/admin/content/cards/generate')
  const cards = await owner.json('GET', '/api/v1/admin/content/cards')
  const { published } = await owner.json('POST', '/api/v1/admin/content/cards/publish', { ids: cards.map((c) => c.id) })
  return published
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0

/** Cada aluno pede o cartão, pensa de 2 a 5 segundos e responde; às vezes olha o painel. */
async function crowd(students, until, times, errors) {
  await Promise.all(
    students.map(async (browser) => {
      const session = randomUUID()
      await pause(Math.random() * 3000)
      const timed = async (name, method, path, body) => {
        const began = performance.now()
        const response = await browser.send(method, path, body).catch((error) => ({ ok: false, status: error.message }))
        const text = response.text ? await response.text() : ''
        ;(times[name] ??= []).push(performance.now() - began)
        if (!response.ok) errors[`${name} ${response.status}`] = (errors[`${name} ${response.status}`] ?? 0) + 1
        return response.ok ? JSON.parse(text || 'null') : null
      }
      for (let turn = 0; Date.now() < until; turn++) {
        if (turn % 5 === 0) await timed('painel', 'GET', '/api/v1/study/overview')
        const next = await timed('próximo cartão', 'GET', '/api/v1/study/next')
        await pause(2000 + Math.random() * 3000)
        if (!next?.card) continue
        await timed('responder', 'POST', '/api/v1/study/reviews', {
          id: randomUUID(),
          cardId: next.card.id,
          sessionId: session,
          rating: ['ERREI', 'DIFICIL', 'BOM', 'FACIL'][Math.floor(Math.random() * 4)],
          ordinal: next.ordinal,
          durationMs: 3000,
        })
      }
    }),
  )
}

function memory() {
  if (process.platform !== 'win32') return spawnSync('ps', ['-o', 'rss=', '-p', String(server.pid)]).stdout.toString() / 1024
  const out = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${server.pid}).WorkingSet64`])
  return Number(out.stdout.toString()) / 1024 / 1024
}

try {
  console.log('1. Do computador para o servidor')
  const dev = await start('dev', { SPRING_PROFILES_ACTIVE: 'dev' })
  const author = new Browser()
  await author.login('admin@exemplo.test', 'estudar-anatomia-2026')
  await author.json('POST', '/api/v1/admin/content/sources', {
    id: 'demo-ensaio',
    type: 'DOCUMENTO',
    title: 'DEMO fonte do ensaio',
    rights: 'LICENCA_ABERTA',
    license: 'CC0 1.0',
  })
  const map = await publishMap(author, 'DEMO mapa do ensaio')
  const cards = await fillCards(author)
  const file = pdf('DEMO pagina do ensaio')
  const form = new FormData()
  form.append('file', new Blob([file], { type: 'application/pdf' }), 'aula.pdf')
  await author.json('POST', '/api/v1/admin/content/sources/demo-ensaio/file', form)
  console.log(`  conteúdo de teste: 1 mapa, ${cards} cartões, 1 PDF`)
  await kill()

  const key = randomBytes(32).toString('hex')
  const production = {
    SPRING_PROFILES_ACTIVE: 'prod',
    FISIOVISION_DB_KEY: key,
    FISIOVISION_PUBLIC_URL: 'https://localhost',
    FISIOVISION_ADMIN_EMAIL: 'dona@exemplo.test',
    FISIOVISION_PRIVACY_CONTROLLER: 'Ensaio',
    FISIOVISION_PRIVACY_CONTACT: 'ensaio@exemplo.test',
    FISIOVISION_BACKUP_CRON: '*/5 * * * * *',
    FISIOVISION_BACKUP_KEEP: '3',
  }
  await cp(join(dev.dir, 'db'), join(work, 'prod/db'), { recursive: true })
  await cp(join(dev.dir, 'media'), join(work, 'prod/media'), { recursive: true })
  let prod = await start('prod', { ...production, FISIOVISION_DB_PREVIOUS_KEY: DEV_KEY })
  ok(prod.log.join('').includes('Chave do banco trocada'), 'a chave pública de desenvolvimento foi trocada')
  const refused = await new Browser().login('admin@exemplo.test', 'estudar-anatomia-2026')
  ok(refused.status === 403, 'a conta de teste, com senha pública, não entra')
  const owner = await register(prod.dir, 'dona@exemplo.test', 'Dona')
  const me = await owner.json('GET', '/api/v1/me')
  ok(me.roles.includes('ADMIN'), 'quem confirma o e-mail escolhido vira a administração')
  const same = async (browser) =>
    Buffer.from(await (await browser.send('GET', '/api/v1/library/demo-ensaio/file')).arrayBuffer()).equals(file)
  ok((await owner.send('GET', `/api/v1/diagrams/${map}`)).ok, 'o conteúdo publicado veio junto')
  ok(await same(owner), 'o PDF cifrado abre igual ao original')

  console.log('2. Backup, desastre e restauração')
  const existing = new Set(await readdir(join(prod.dir, 'backups')).catch(() => []))
  let backup
  while (!backup) {
    await pause(500)
    const files = (await readdir(join(prod.dir, 'backups')).catch(() => [])).filter((f) => /^fisiovision-.*\.db$/.test(f))
    // O segundo backup novo: o primeiro pode ter começado antes das últimas gravações.
    const fresh = files.filter((f) => !existing.has(f)).sort()
    if (fresh.length >= 2) backup = fresh.at(-1)
  }
  await mkdir(join(work, 'outro-disco'), { recursive: true })
  await cp(join(prod.dir, 'backups', backup), join(work, 'outro-disco', backup))
  await cp(join(prod.dir, 'media/fontes'), join(work, 'outro-disco/fontes'), { recursive: true })
  const late = await publishMap(owner, 'DEMO mapa depois do backup')
  await kill()
  const disaster = performance.now()
  await rm(join(prod.dir, 'db'), { recursive: true })
  await rm(join(prod.dir, 'media'), { recursive: true })
  await mkdir(join(prod.dir, 'db'), { recursive: true })
  await cp(join(work, 'outro-disco', backup), join(prod.dir, 'db/fisiovision.db'))
  await cp(join(work, 'outro-disco/fontes'), join(prod.dir, 'media/fontes'), { recursive: true })
  prod = await start('prod', { ...production, FISIOVISION_BACKUP_CRON: '-' })
  console.log(`  no ar de novo em ${((performance.now() - disaster) / 1000).toFixed(1)} s (${prod.ms} ms do servidor subindo)`)
  const back = new Browser()
  ok((await back.login('dona@exemplo.test', PASSWORD)).ok, 'a conta entra com a mesma senha')
  ok((await back.send('GET', `/api/v1/diagrams/${map}`)).ok, 'o conteúdo de antes do backup está lá')
  ok(await same(back), 'o PDF restaurado abre igual ao original')
  ok((await back.send('GET', `/api/v1/diagrams/${late}`)).status === 404, 'o que veio depois do backup se perdeu, como esperado')

  console.log(`3. Carga: servidor com ${cores} núcleos e ${heap} MB para o Java, ${cards} cartões`)
  const most = Math.max(...crowds)
  const began = performance.now()
  const students = []
  while (students.length < most) {
    const batch = Array.from({ length: Math.min(20, most - students.length) }, () =>
      register(prod.dir, `ensaio-${randomUUID()}@exemplo.test`, 'Aluno do ensaio'),
    )
    students.push(...(await Promise.all(batch)))
  }
  console.log(`  ${most} cadastros completos em ${((performance.now() - began) / 1000).toFixed(1)} s`)
  for (const size of crowds) {
    const times = {}
    const errors = {}
    await crowd(students.slice(0, size), Date.now() + seconds * 1000, times, errors)
    const all = Object.values(times).flat().length
    console.log(`  ${size} alunos ao mesmo tempo: ${(all / seconds).toFixed(0)} pedidos por segundo, memória ${memory().toFixed(0)} MB`)
    for (const [name, list] of Object.entries(times)) {
      list.sort((a, b) => a - b)
      const [half, most95, most99] = [0.5, 0.95, 0.99].map((p) => `${percentile(list, p).toFixed(0)} ms`)
      console.log(`    ${name}: metade até ${half}, 95% até ${most95}, 99% até ${most99} (${list.length} pedidos)`)
    }
    console.log(`    erros: ${Object.keys(errors).length ? JSON.stringify(errors) : 'nenhum'}`)
  }
  const size = await stat(join(prod.dir, 'db/fisiovision.db'))
  console.log(`  banco no fim: ${(size.size / 1024 / 1024).toFixed(1)} MB`)
  console.log('Ensaio completo.')
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
} finally {
  if (server && server.exitCode === null) await kill()
  await rm(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}
