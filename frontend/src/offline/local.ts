import type { Mark, StudyCard } from '../api/client'
import { Clinical } from './clinical'
import { Quiz } from './quiz'
import { Study } from './study'
import type { ContentPack, Entry, ProgressCopy, Queued } from './types'
import type { Vault } from './vault'

/*
 * O que o aparelho sabe agora: a cópia do progresso com a fila por cima. Nada é somado e guardado: a conta se refaz a
 * partir da cópia e da fila, então reenviar, repetir ou perder uma resposta do servidor não estraga o progresso.
 */
export const CONTENT = 'conteudo'
export const PROGRESS = 'progresso'
export const PAGES = 'telas'
export const QUEUE = 'fila/'

/** Telas que não mudam com o estudo, pelo endereço, como o servidor respondeu. */
export type Pages = Record<string, unknown>

const nameOf = (entry: Entry): string => {
  switch (entry.kind) {
    case 'cartao':
    case 'tentativa':
    case 'percurso':
    case 'marca':
      return `${QUEUE}${entry.kind}/${entry.value.id}`
    case 'fase':
      return `${QUEUE}fase/${entry.value.protocolId}/${entry.value.phaseId}`
    case 'limites':
      return `${QUEUE}limites`
  }
}

export interface Content extends ContentPack {
  version: string
}

export interface Local {
  study: Study
  quiz: Quiz
  clinical: Clinical
  marks: Map<string, Mark>
  content: Content
}

/** Outra aba gravou no cofre: o que esta guardou na memória já não vale. */
const others = typeof BroadcastChannel === 'undefined' ? undefined : new BroadcastChannel('fisionation-cofre')

export class Desk {
  private contentRead: Promise<Content | undefined> | undefined
  private progressRead: Promise<ProgressCopy | undefined> | undefined
  private pagesRead: Promise<Pages | undefined> | undefined
  private queueRead: Promise<Map<string, Queued>> | undefined
  /** Muda a cada gravação da fila, para a tela mostrar quantas respostas faltam enviar. */
  onChange: () => void = () => {}

  constructor(
    readonly vault: Vault,
    private readonly now: () => number = Date.now,
  ) {
    others?.addEventListener('message', this.forget)
  }

  close() {
    others?.removeEventListener('message', this.forget)
  }

  /** Mexeram na fila por fora: lê de novo e avisa as outras abas. */
  reload() {
    this.queueRead = undefined
    this.changed()
  }

  private readonly forget = () => {
    this.contentRead = undefined
    this.progressRead = undefined
    this.pagesRead = undefined
    this.queueRead = undefined
    this.onChange()
  }

  private changed() {
    others?.postMessage('mudou')
    this.onChange()
  }

  content() {
    this.contentRead ??= this.vault.get<Content>(CONTENT)
    return this.contentRead
  }

  pages() {
    this.pagesRead ??= this.vault.get<Pages>(PAGES)
    return this.pagesRead
  }

  async savePages(pages: Pages) {
    await this.vault.put(PAGES, pages)
    this.pagesRead = Promise.resolve(pages)
    this.changed()
  }

  progress() {
    this.progressRead ??= this.vault.get<ProgressCopy>(PROGRESS)
    return this.progressRead
  }

  /** A fila na ordem em que as coisas aconteceram. */
  async queue(): Promise<Map<string, Queued>> {
    this.queueRead ??= this.vault
      .list<Queued>(QUEUE)
      .then((found) => new Map([...found].sort(([, a], [, b]) => a.at - b.at)))
    return this.queueRead
  }

  async pending(): Promise<Map<string, Queued>> {
    return new Map([...(await this.queue())].filter(([, entry]) => !entry.sent))
  }

  async saveContent(content: Content) {
    await this.vault.put(CONTENT, content)
    this.contentRead = Promise.resolve(content)
    this.changed()
  }

  /** Cópia nova do servidor: as linhas já enviadas antes de [askedAt] estão dentro dela e saem da fila. */
  async saveProgress(copy: ProgressCopy, askedAt: number) {
    await this.vault.put(PROGRESS, copy)
    this.progressRead = Promise.resolve(copy)
    const queue = await this.queue()
    const done = [...queue].filter(([, entry]) => entry.sent && entry.at < askedAt).map(([name]) => name)
    await this.vault.drop(...done)
    this.queueRead = undefined
    this.changed()
  }

  async add(entry: Entry, sent: boolean) {
    const line: Queued = { ...entry, sent, stamp: crypto.randomUUID(), at: this.now() }
    const name = nameOf(entry)
    await this.vault.put(name, line)
    this.queueRead = undefined
    this.changed()
  }

  /** O servidor recebeu. Se a linha mudou enquanto ia, ela fica para a próxima viagem. */
  async sent(lines: Map<string, Queued>) {
    this.queueRead = undefined
    const queue = await this.queue()
    for (const [name, line] of lines) {
      const current = queue.get(name)
      if (current?.stamp === line.stamp) await this.vault.put(name, { ...current, sent: true })
    }
    this.queueRead = undefined
    this.changed()
  }

  /** Junta tudo. Nulo enquanto o aparelho ainda não baixou o conteúdo e o progresso. */
  async local(): Promise<Local | undefined> {
    const [content, copy, queue] = await Promise.all([this.content(), this.progress(), this.queue()])
    if (!content || !copy) return undefined
    const study = new Study(this.vault.userId, content.cards as StudyCard[], copy.study, this.now)
    const quiz = new Quiz(content.questions, content.quizzes, copy.assessment, this.now)
    const clinical = new Clinical(content.clinical, content.notices, copy.clinical, this.now)
    const marks = new Map(copy.marks.map((mark) => [mark.id, mark]))
    for (const { kind, value } of queue.values()) {
      if (kind === 'cartao') await study.apply(value)
      else if (kind === 'tentativa') quiz.apply(value)
      else if (kind === 'percurso') clinical.applyRun(value)
      else if (kind === 'fase') clinical.applyPhase(value)
      else if (kind === 'limites') study.applySettings(value)
      else applyMark(marks, value)
    }
    return { study, quiz, clinical, marks, content }
  }
}

type MarkLine = Extract<Entry, { kind: 'marca' }>['value']

function applyMark(marks: Map<string, Mark>, { id, sourceId, mark, at }: MarkLine) {
  if (!mark) {
    marks.delete(id)
    return
  }
  const known = marks.get(id)
  marks.set(id, {
    ...mark,
    // O trecho não muda depois de marcado; cor e nota, sim. Igual ao servidor.
    ...(known && { quote: known.quote, prefix: known.prefix, suffix: known.suffix, kind: known.kind }),
    ...(known && { startOffset: known.startOffset, endOffset: known.endOffset, page: known.page }),
    color: mark.color ?? known?.color,
    note: mark.note?.trim() || undefined,
    id,
    sourceId,
    sourceTitle: known?.sourceTitle ?? '',
    fileSha256: known?.fileSha256 ?? '',
    updatedAt: at,
  })
}
