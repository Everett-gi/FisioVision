import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { type FormEvent, useState } from 'react'
import { api, type Source, sourcesQuery, unwrap } from '../../api/client'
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
  url: '',
  rights: 'RESERVADO',
  license: '',
  note: '',
}

const fromSource = (s: Source): Form => ({
  id: s.id,
  type: s.type,
  title: s.title,
  authors: s.authors ?? '',
  publisher: s.publisher ?? '',
  edition: s.edition ?? '',
  year: s.year?.toString() ?? '',
  isbn: s.isbn ?? '',
  url: s.url ?? '',
  rights: s.rights,
  license: s.license ?? '',
  note: s.note ?? '',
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
    url: blank(f.url),
    license: blank(f.license),
    note: blank(f.note),
  }
}

export function SourcesPage() {
  const can = useAdmin()
  const sources = useQuery(sourcesQuery)
  const [creating, setCreating] = useState(false)
  if (can.loading) return <Skeleton lines={6} label="Carregando" />
  if (!can.content) return <Notice title="Fontes">Sua conta não cadastra fontes.</Notice>
  return (
    <div className={`${css.page} ${ed.page}`}>
      <header>
        <h1>Fontes</h1>
        <p className={ed.lead}>
          O PDF enviado fica cifrado no servidor e só a área docente lê o texto. Alunos veem a referência,
          nunca o arquivo.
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
      <ul className={css.rows}>
        {sources.data
          ?.filter((s) => s.type !== 'MODELO_3D')
          .map((source) => (
            <SourceRow key={source.id} source={source} />
          ))}
      </ul>
    </div>
  )
}

function SourceRow({ source }: { source: Source }) {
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
          <SourceEditor source={source} onDone={() => setEditing(false)} />
          <Upload source={source} />
          {source.fileStored && <Extract source={source} />}
          <Reading source={source} />
        </>
      )}
    </li>
  )
}

function SourceEditor({ source, onDone }: { source?: Source; onDone: () => void }) {
  const client = useQueryClient()
  const [form, setForm] = useState<Form>(source ? fromSource(source) : empty)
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
      await client.invalidateQueries({ queryKey: ['sources'] })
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
      <Field label="Observação editorial" value={form.note} onChange={set('note')} />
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
    onSuccess: () => client.invalidateQueries({ queryKey: ['sources'] }),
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

function Extract({ source }: { source: Source }) {
  const client = useQueryClient()
  const extract = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/admin/content/sources/{id}/extract-fichas', {
          params: { path: { id: source.id } },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['content'] }),
  })
  return (
    <div className={`${css.form} ${ed.new}`}>
      <p>
        Cria rascunhos de ficha para os músculos cujo nome em português vem desta fonte, lendo origem,
        inserção, ação e inervação da página citada. Nada é publicado sem revisão.
      </p>
      <FormError message={message(extract.error)} />
      {extract.data && (
        <Done title={`${extract.data.created} rascunhos criados`}>
          {extract.data.alreadyHadFicha > 0 && `${extract.data.alreadyHadFicha} estruturas já tinham ficha. `}
          {extract.data.needsManualWork.length > 0 &&
            `Precisam de preenchimento à mão: ${extract.data.needsManualWork.join(', ')}.`}
        </Done>
      )}
      <div className={css.actions}>
        <button
          type="button"
          className={css.secondary}
          onClick={() => extract.mutate()}
          disabled={extract.isPending}
        >
          Extrair rascunhos de ficha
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
      await client.invalidateQueries({ queryKey: ['sources'] })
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
