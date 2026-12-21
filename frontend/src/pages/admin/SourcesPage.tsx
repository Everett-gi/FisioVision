import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { api, type Source, unwrap } from '../../api/client'
import { plural } from '../../study/words'
import { formCss as css, Done, Field, FormError } from '../../ui/forms'
import { Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { AdminNav, useAdmin } from './AdminNav'
import ed from './admin.module.css'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

const TYPES: Record<Source['type'], string> = {
  LIVRO: 'Livro',
  APOSTILA: 'Apostila',
  AULA: 'Slides de aula',
  ARTIGO: 'Artigo',
  DOCUMENTO: 'Documento',
  MODELO_3D: 'Modelo 3D',
  SITE: 'Site',
}
const RIGHTS: Record<Source['rights'], string> = {
  RESERVADO: 'Direitos reservados',
  LICENCA_ABERTA: 'Licença aberta',
  NAO_INFORMADO: 'Não informado',
}

type Form = {
  id: string
  type: Source['type']
  title: string
  authors: string
  publisher: string
  edition: string
  year: string
  isbn: string
  doi: string
  url: string
  rights: Source['rights']
  license: string
  note: string
}

const empty: Form = {
  id: '',
  type: 'LIVRO',
  title: '',
  authors: '',
  publisher: '',
  edition: '',
  year: '',
  isbn: '',
  doi: '',
  url: '',
  rights: 'RESERVADO',
  license: '',
  note: '',
}

const fromSource = (s: Source, note?: string | null): Form => ({
  id: s.id,
  type: s.type,
  title: s.title,
  authors: s.authors ?? '',
  publisher: s.publisher ?? '',
  edition: s.edition ?? '',
  year: s.year?.toString() ?? '',
  isbn: s.isbn ?? '',
  doi: s.doi ?? '',
  url: s.url ?? '',
  rights: s.rights,
  license: s.license ?? '',
  note: note ?? '',
})

// Campo vazio vai como ausente, não como texto vazio: o servidor valida formato do que vier.
const toBody = (f: Form) => {
  const blank = (v: string) => v.trim() || undefined
  return {
    id: f.id,
    type: f.type,
    title: f.title,
    rights: f.rights,
    authors: blank(f.authors),
    publisher: blank(f.publisher),
    edition: blank(f.edition),
    year: f.year ? Number(f.year) : undefined,
    isbn: blank(f.isbn),
    doi: blank(f.doi),
    url: blank(f.url),
    license: blank(f.license),
    note: blank(f.note),
  }
}

const EDITABLE = ['editable-sources']
const CLOSED = ['closed-sources']

/** A lista do dono, com a observação editorial, e a do Acervo, que não a tem, e a das que não servem mudam juntas. */
const refresh = (client: QueryClient) =>
  Promise.all([
    client.invalidateQueries({ queryKey: EDITABLE }),
    client.invalidateQueries({ queryKey: ['sources'] }),
    client.invalidateQueries({ queryKey: CLOSED }),
  ])

export function SourcesPage() {
  const can = useAdmin()
  const sources = useQuery({
    queryKey: EDITABLE,
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/content/sources')),
  })
  const [creating, setCreating] = useState(false)
  if (can.loading) return <Skeleton lines={6} label="Carregando" />
  if (!can.content) return <Notice title="Fontes">Sua conta não cadastra fontes.</Notice>
  return (
    <div className={`${css.page} ${ed.page}`}>
      <header>
        <h1>Fontes</h1>
        <p className={ed.lead}>
          O PDF enviado fica cifrado no servidor. Quem estuda vê a referência, e só abre o arquivo se você
          liberar a leitura.
        </p>
      </header>
      <AdminNav />
      {creating ? (
        <SourceEditor onDone={() => setCreating(false)} />
      ) : (
        <button type="button" className={ui.button} onClick={() => setCreating(true)}>
          Nova fonte
        </button>
      )}
      {sources.isPending && <Skeleton lines={5} label="Carregando fontes" />}
      {sources.isError && (
        <Notice title="Não consegui carregar as fontes" retry={() => void sources.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      <ClosedSources />
      <ul className={css.rows} aria-label="Fontes cadastradas">
        {sources.data
          ?.filter(({ source }) => source.type !== 'MODELO_3D')
          .map(({ source, note }) => (
            <SourceRow key={source.id} source={source} note={note} />
          ))}
      </ul>
    </div>
  )
}

/** Fontes sem licença que sirva: o dono vê o que segura cada uma e apaga as que nada segura. */
function ClosedSources() {
  const client = useQueryClient()
  const [confirming, setConfirming] = useState(false)
  const closed = useQuery({
    queryKey: CLOSED,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/content/sources/closed')),
  })
  const remove = useMutation({
    mutationFn: async () => unwrap(await api.DELETE('/api/v1/admin/content/sources/closed')),
    onSuccess: async () => {
      setConfirming(false)
      // Fonte, acervo, casos e citações: muita tela depende do que saiu.
      await client.invalidateQueries()
    },
  })
  if (!closed.data?.length) return null
  const loose = closed.data.filter((s) => s.uses.length === 0)
  const files = loose.filter((s) => s.fileStored).length
  const drafts = new Set(loose.flatMap((s) => s.shippedDrafts)).size
  return (
    <section className={css.section} aria-label="Fontes que não servem">
      <h2>Fontes que não servem</h2>
      <p>
        O app só usa fonte com licença escrita que deixe adaptar e vender: CC0, domínio público, CC BY ou CC
        BY-SA. Estas não têm. Se alguma tiver, corrija a licença em "Editar e enviar PDF".
      </p>
      <ul className={css.rows}>
        {closed.data.map((s) => (
          <li key={s.id}>
            <span>
              <strong>{s.title}</strong>
              <small>
                {s.license ?? 'Sem licença aberta'}
                {s.fileStored && ' · PDF no servidor'}
                {s.marks > 0 && ` · ${plural(s.marks, 'destaque', 'destaques')} de quem estuda`}
                {s.shippedDrafts.length > 0 &&
                  ` · rascunho que veio com o app: ${s.shippedDrafts.join('; ')}`}
              </small>
              {s.uses.length > 0 && <small>Fica, porque ainda é citada em: {s.uses.join('; ')}.</small>}
            </span>
          </li>
        ))}
      </ul>
      <FormError message={message(remove.error)} />
      {loose.length > 0 && !confirming && (
        <div className={css.actions}>
          <button type="button" className={css.danger} onClick={() => setConfirming(true)}>
            Apagar {plural(loose.length, 'fonte sem uso', 'fontes sem uso')}
          </button>
        </div>
      )}
      {loose.length > 0 && confirming && (
        <>
          <p>
            Saem {plural(loose.length, 'fonte', 'fontes')}, {plural(files, 'PDF guardado', 'PDFs guardados')}{' '}
            no servidor e {plural(drafts, 'rascunho', 'rascunhos')} de caso que veio com o app. O banco é
            copiado antes. Os PDFs não voltam por essa cópia.
          </p>
          <div className={css.actions}>
            <button
              type="button"
              className={css.danger}
              onClick={() => remove.mutate()}
              disabled={remove.isPending}
            >
              {remove.isPending ? 'Apagando…' : 'Apagar agora'}
            </button>
            <button type="button" className={css.secondary} onClick={() => setConfirming(false)}>
              Cancelar
            </button>
          </div>
        </>
      )}
    </section>
  )
}

function SourceRow({ source, note }: { source: Source; note?: string | null }) {
  const [editing, setEditing] = useState(false)
  return (
    <li style={{ display: 'grid' }}>
      <span>
        <strong>{source.title}</strong>
        <small>
          {TYPES[source.type]} · {RIGHTS[source.rights]}
          {source.pageCount && ` · ${source.pageCount} páginas`}
          {source.fileStored ? ' · PDF no servidor' : ' · PDF não enviado'}
          {source.readable ? ' · leitura liberada' : ''}
        </small>
      </span>
      <div className={css.actions}>
        <button
          type="button"
          className={css.secondary}
          onClick={() => setEditing(!editing)}
          aria-expanded={editing}
        >
          {editing ? 'Fechar' : 'Editar e enviar PDF'}
        </button>
      </div>
      {editing && (
        <>
          <SourceEditor source={source} note={note} onDone={() => setEditing(false)} />
          <Upload source={source} />
          <Reading source={source} />
        </>
      )}
    </li>
  )
}

function SourceEditor({
  source,
  note,
  onDone,
}: {
  source?: Source
  note?: string | null
  onDone: () => void
}) {
  const client = useQueryClient()
  const [form, setForm] = useState<Form>(source ? fromSource(source, note) : empty)
  const set = (key: keyof Form) => (e: { target: { value: string } }) =>
    setForm({ ...form, [key]: e.target.value })
  const save = useMutation({
    mutationFn: async () =>
      source
        ? unwrap(
            await api.PUT('/api/v1/admin/content/sources/{id}', {
              params: { path: { id: source.id } },
              body: toBody(form),
            }),
          )
        : unwrap(await api.POST('/api/v1/admin/content/sources', { body: toBody(form) })),
    onSuccess: async () => {
      await refresh(client)
      onDone()
    },
  })
  return (
    <form
      className={`${css.form} ${ed.new}`}
      onSubmit={(e: FormEvent) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      {!source && (
        <Field
          label="Identificador"
          hint="Curto, sem acento nem espaço. Não muda depois: as citações apontam para ele."
          value={form.id}
          onChange={set('id')}
          pattern="[a-z0-9]+(-[a-z0-9]+)*"
        />
      )}
      <Field label="Título" value={form.title} onChange={set('title')} />
      <Field label="Autoria" value={form.authors} onChange={set('authors')} />
      <div className={css.field}>
        <label htmlFor="tipo">Tipo</label>
        <select id="tipo" className={css.secondary} value={form.type} onChange={set('type')}>
          {Object.entries(TYPES)
            .filter(([k]) => k !== 'MODELO_3D')
            .map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
        </select>
      </div>
      <Field label="Editora ou instituição" value={form.publisher} onChange={set('publisher')} />
      <Field label="Edição" value={form.edition} onChange={set('edition')} />
      <Field label="Ano" inputMode="numeric" value={form.year} onChange={set('year')} />
      <Field label="ISBN" value={form.isbn} onChange={set('isbn')} />
      <Field label="DOI" value={form.doi} onChange={set('doi')} />
      <Field label="Endereço na internet" type="url" value={form.url} onChange={set('url')} />
      <div className={css.field}>
        <label htmlFor="direitos">Direitos de uso</label>
        <select id="direitos" className={css.secondary} value={form.rights} onChange={set('rights')}>
          {Object.entries(RIGHTS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      </div>
      {form.rights === 'LICENCA_ABERTA' && (
        <Field label="Qual licença" value={form.license} onChange={set('license')} />
      )}
      <Field
        label="Observação editorial"
        hint="Só a administração vê."
        value={form.note}
        onChange={set('note')}
      />
      <FormError message={message(save.error)} />
      <div className={css.actions}>
        <button type="submit" className={ui.button} disabled={save.isPending || !form.title.trim()}>
          Salvar fonte
        </button>
        <button type="button" className={css.secondary} onClick={onDone}>
          Cancelar
        </button>
      </div>
    </form>
  )
}

function Upload({ source }: { source: Source }) {
  const client = useQueryClient()
  const [file, setFile] = useState<File>()
  const upload = useMutation({
    mutationFn: async () => {
      const body = new FormData()
      body.append('file', file as File)
      return unwrap(
        await api.POST('/api/v1/admin/content/sources/{id}/file', {
          params: { path: { id: source.id } },
          // biome-ignore lint/suspicious/noExplicitAny: o contrato descreve multipart como objeto; o envio real é FormData
          body: body as any,
          bodySerializer: (b) => b as unknown as FormData,
        }),
      )
    },
    onSuccess: () => refresh(client),
  })
  return (
    <div className={`${css.form} ${ed.new}`}>
      <label className={css.field}>
        <span>{source.fileStored ? 'Enviar versão nova do PDF' : 'Enviar o PDF'}</span>
        <input type="file" accept="application/pdf" onChange={(e) => setFile(e.target.files?.[0])} />
      </label>
      <p className={css.hint}>Até 100 MB. O arquivo é conferido e lido no servidor.</p>
      <FormError message={message(upload.error)} />
      {upload.data && (
        <Done title="PDF guardado">
          {upload.data.pages} páginas
          {upload.data.pagesWithoutText > 0 && `, ${upload.data.pagesWithoutText} sem texto (imagem)`}.
        </Done>
      )}
      <div className={css.actions}>
        <button
          type="button"
          className={ui.button}
          onClick={() => upload.mutate()}
          disabled={!file || upload.isPending}
        >
          {upload.isPending ? 'Enviando…' : 'Enviar'}
        </button>
      </div>
    </div>
  )
}

/**
 * Liberar a leitura do PDF para quem estuda. Só com motivo: licença aberta ou autorização de quem tem o
 * direito. Sem isso, o app só cita a fonte.
 */
function Reading({ source }: { source: Source }) {
  const client = useQueryClient()
  const open = source.readable
  const [basis, setBasis] = useState(source.readingBasis ?? '')
  const save = useMutation({
    mutationFn: async (next: boolean) =>
      unwrap(
        await api.PUT('/api/v1/admin/content/sources/{id}/reading', {
          params: { path: { id: source.id } },
          body: { open: next, basis: next ? basis : null },
        }),
      ),
    onSuccess: async () => {
      await refresh(client)
      await client.invalidateQueries({ queryKey: ['library'] })
    },
  })
  return (
    <section className={css.section} aria-label={`Leitura no app: ${source.title}`}>
      <h3>Leitura no app</h3>
      <p className={css.hint}>
        {source.readable
          ? 'Quem estuda pode abrir este PDF no app, destacar trechos e anotar.'
          : 'Fechada: quem estuda vê a citação, não o arquivo. Libere só com licença aberta ou autorização de quem tem o direito.'}
        {!source.fileStored && ' Envie o PDF antes.'}
      </p>
      {!open && (
        <Field
          label="Por que pode ser liberada"
          hint="Ex.: licença CC BY 4.0; autorização por escrito da autora em 10/12/2026."
          value={basis}
          maxLength={500}
          onChange={(e) => setBasis(e.target.value)}
        />
      )}
      <FormError message={save.error instanceof Error ? save.error.message : undefined} />
      <div className={css.actions}>
        {open ? (
          <button
            type="button"
            className={css.danger}
            onClick={() => save.mutate(false)}
            disabled={save.isPending}
          >
            Fechar a leitura
          </button>
        ) : (
          <button
            type="button"
            className={css.secondary}
            onClick={() => save.mutate(true)}
            disabled={save.isPending || !basis.trim() || !source.fileStored}
          >
            Liberar a leitura
          </button>
        )}
      </div>
    </section>
  )
}
