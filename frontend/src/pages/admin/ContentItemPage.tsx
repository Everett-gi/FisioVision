import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type ItemView, type Reference, sourcesQuery, unwrap, type VersionView } from '../../api/client'
import { Link, useParams } from '../../nav'
import { formCss as css, FormError } from '../../ui/forms'
import { Citation, Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { useAdmin } from './AdminNav'
import ad from './admin.module.css'
import { FICHA_FIELDS, STATE_LABELS } from './fields'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const itemKey = (id: string) => ['content', 'item', id]

export function ContentItemPage() {
  const { itemId } = useParams('/admin/conteudo/:itemId')
  const can = useAdmin()
  const item = useQuery({
    queryKey: itemKey(itemId),
    enabled: can.content,
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/content/items/{id}', { params: { path: { id: itemId } } })),
  })
  const [focus, setFocus] = useState<Reference>()

  if (can.loading || (can.content && item.isPending)) return <Skeleton lines={8} label="Carregando a ficha" />
  if (!can.content) return <Notice title="Administração">Sua conta não tem acesso a esta área.</Notice>
  if (item.isError) return <Notice title="Ficha não encontrada">{message(item.error)}</Notice>
  if (!item.data) return <Skeleton lines={8} label="Carregando a ficha" />

  const { open, published, conceptName, group } = item.data
  return (
    <div className={ad.workspace}>
      <header>
        <p>
          <Link to="/admin/conteudo" search={{}}>
            Conteúdo
          </Link>
        </p>
        <h1>{conceptName}</h1>
        <p className={ad.lead}>
          {open ? `${STATE_LABELS[open.state]} · versão ${open.number}` : 'Sem versão em trabalho'}
          {published && ` · versão ${published.number} publicada`}
          {group && ` · vale para o grupo: ${group}`}
        </p>
      </header>
      <div className={ad.editor}>
        <div>
          {open ? <Draft item={item.data} version={open} onFocus={setFocus} /> : <Start item={item.data} />}
          {published && (
            <section className={css.section}>
              <h2>No ar: versão {published.number}</h2>
              <ReadOnly version={published} onFocus={setFocus} />
              {!open && <Archive item={item.data} />}
            </section>
          )}
        </div>
        <aside className={ad.aside}>
          <SourcePage reference={focus ?? open?.references[0] ?? published?.references[0]} />
        </aside>
      </div>
    </div>
  )
}

function Start({ item }: { item: ItemView }) {
  const client = useQueryClient()
  const revise = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/admin/content/items/{id}/revision', { params: { path: { id: item.id } } }),
      ),
    onSuccess: (data) => client.setQueryData(itemKey(item.id), data),
  })
  if (!item.published) return null
  return (
    <div className={css.actions}>
      <button type="button" className={ui.button} onClick={() => revise.mutate()} disabled={revise.isPending}>
        Criar nova versão
      </button>
      <FormError message={message(revise.error)} />
    </div>
  )
}

function Archive({ item }: { item: ItemView }) {
  const client = useQueryClient()
  const archive = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/admin/content/items/{id}/archive', { params: { path: { id: item.id } } }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: ['content'] })
      await client.invalidateQueries({ queryKey: ['ficha'] })
    },
  })
  return (
    <div className={css.actions}>
      <button
        type="button"
        className={css.danger}
        onClick={() => archive.mutate()}
        disabled={archive.isPending}
      >
        Tirar do ar
      </button>
      <FormError message={message(archive.error)} />
    </div>
  )
}

/** Rascunho: edita, salva, e publica quando bater com a fonte. Publicar salva o que está na tela antes. */
function Draft(props: { item: ItemView; version: VersionView; onFocus: (r: Reference) => void }) {
  const { item, version, onFocus } = props
  const client = useQueryClient()
  const sources = useQuery(sourcesQuery)
  const [fields, setFields] = useState<Record<string, string>>(version.fields)
  const [refs, setRefs] = useState<Reference[]>(version.references)
  const [contentChange, setContentChange] = useState(false)
  useEffect(() => {
    setFields(version.fields)
    setRefs(version.references)
  }, [version])
  const dirty = JSON.stringify([fields, refs]) !== JSON.stringify([version.fields, version.references])
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/content/items/{id}/draft', {
          params: { path: { id: item.id } },
          body: { fields, references: refs },
        }),
      ),
    onSuccess: (data) => client.setQueryData(itemKey(item.id), data),
  })
  const refresh = async () => {
    await client.invalidateQueries({ queryKey: ['content'] })
    await client.invalidateQueries({ queryKey: ['ficha'] })
    await client.invalidateQueries({ queryKey: ['study'] })
  }
  const publish = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync()
      unwrap(
        await api.POST('/api/v1/admin/content/items/{id}/publish', {
          params: { path: { id: item.id } },
          body: { contentChange },
        }),
      )
    },
    onSuccess: refresh,
  })
  const discard = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.DELETE('/api/v1/admin/content/items/{id}/draft', { params: { path: { id: item.id } } }),
      ),
    onSuccess: refresh,
  })
  const usable = (sources.data ?? []).filter((s) => s.type !== 'MODELO_3D')
  const add = (field: string) =>
    setRefs([...refs, { field, sourceId: usable[0]?.id ?? '', pageStart: 1, pageEnd: 1 }])
  const update = (index: number, change: Partial<Reference>) =>
    setRefs(refs.map((r, i) => (i === index ? { ...r, ...change } : r)))

  if (discard.isSuccess) {
    return (
      <p>
        Rascunho descartado.{' '}
        <Link to="/admin/conteudo" search={{}}>
          Voltar ao conteúdo
        </Link>
      </p>
    )
  }
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      {version.origin === 'EXTRACAO' && (
        <p className={ad.note}>
          Texto extraído automaticamente. Confira cada campo com a página ao lado antes de publicar.
        </p>
      )}
      {FICHA_FIELDS.filter(([key]) => item.fieldKeys.includes(key)).map(([key, label]) => (
        <div key={key} className={ad.fieldBlock}>
          <label htmlFor={`campo-${key}`}>
            <strong>{label}</strong>
          </label>
          <textarea
            id={`campo-${key}`}
            value={fields[key] ?? ''}
            maxLength={2000}
            onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
          />
          <div className={ad.refs}>
            {refs.map(
              (ref, index) =>
                ref.field === key && (
                  // biome-ignore lint/suspicious/noArrayIndexKey: referências não têm id até serem salvas
                  <fieldset key={index} className={ad.ref}>
                    <legend className="sr-only">Fonte de {label}</legend>
                    <label>
                      Fonte
                      <select
                        value={ref.sourceId}
                        onChange={(e) => update(index, { sourceId: e.target.value })}
                      >
                        {usable.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.title}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Página
                      <input
                        type="number"
                        min={1}
                        value={ref.pageStart}
                        onChange={(e) => {
                          const page = Number(e.target.value)
                          update(index, { pageStart: page, pageEnd: Math.max(page, ref.pageEnd) })
                        }}
                      />
                    </label>
                    <label>
                      até
                      <input
                        type="number"
                        min={ref.pageStart}
                        value={ref.pageEnd}
                        onChange={(e) => update(index, { pageEnd: Number(e.target.value) })}
                      />
                    </label>
                    <button type="button" className={css.secondary} onClick={() => onFocus(ref)}>
                      Ver página
                    </button>
                    <button
                      type="button"
                      className={css.secondary}
                      aria-label={`Tirar esta fonte de ${label}`}
                      onClick={() => setRefs(refs.filter((_, i) => i !== index))}
                    >
                      <Trash2 size={18} aria-hidden="true" />
                    </button>
                  </fieldset>
                ),
            )}
            <button
              type="button"
              className={css.secondary}
              onClick={() => add(key)}
              disabled={!usable.length}
            >
              <Plus size={18} aria-hidden="true" /> Fonte para {label.toLowerCase()}
            </button>
          </div>
        </div>
      ))}
      {item.published && (
        <label className={ad.check}>
          <input
            type="checkbox"
            checked={contentChange}
            onChange={(e) => setContentChange(e.target.checked)}
          />
          <span>
            Esta edição muda o que se estuda. Os cartões dos campos alterados voltam a ser novos para todos; o
            histórico fica guardado. Deixe desmarcado para correção de digitação.
          </span>
        </label>
      )}
      <FormError message={message(save.error) ?? message(publish.error) ?? message(discard.error)} />
      <div className={css.actions}>
        <button type="submit" className={css.secondary} disabled={save.isPending || !dirty}>
          {save.isPending ? 'Salvando…' : dirty ? 'Salvar rascunho' : 'Salvo'}
        </button>
        <button
          type="button"
          className={ui.button}
          onClick={() => publish.mutate()}
          disabled={publish.isPending}
        >
          Conferi, publicar
        </button>
        <button
          type="button"
          className={css.danger}
          onClick={() => discard.mutate()}
          disabled={discard.isPending}
        >
          Descartar rascunho
        </button>
      </div>
    </form>
  )
}

function ReadOnly({ version, onFocus }: { version: VersionView; onFocus: (r: Reference) => void }) {
  return (
    <dl className={ad.readonly}>
      {FICHA_FIELDS.filter(([key]) => version.fields[key]).map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            {version.fields[key]}
            {version.references
              .filter((r) => r.field === key)
              .map((r) => (
                <span key={`${r.sourceId}-${r.pageStart}`} className={ad.citeLine}>
                  <Citation sourceId={r.sourceId} page={r.pageStart} />{' '}
                  <button type="button" className={ad.inline} onClick={() => onFocus(r)}>
                    ver página
                  </button>
                </span>
              ))}
          </dd>
        </div>
      ))}
    </dl>
  )
}

/** Texto da página citada, ao lado, para conferir sem abrir o PDF. */
export function SourcePage({ reference }: { reference?: Pick<Reference, 'sourceId' | 'pageStart'> }) {
  const page = useQuery({
    queryKey: ['source-page', reference?.sourceId, reference?.pageStart],
    enabled: Boolean(reference),
    retry: false,
    queryFn: async () =>
      unwrap(
        await api.GET('/api/v1/admin/content/sources/{id}/pages/{page}', {
          params: { path: { id: reference?.sourceId ?? '', page: reference?.pageStart ?? 1 } },
        }),
      ),
  })
  if (!reference) return <p className={css.hint}>Escolha "Ver página" numa fonte para ler o texto aqui.</p>
  return (
    <section aria-label="Página da fonte">
      <h2>
        <Citation sourceId={reference.sourceId} page={reference.pageStart} />
      </h2>
      {page.isPending && <Skeleton lines={6} label="Carregando a página" />}
      {page.isError && (
        <p className={css.hint}>{message(page.error)} Envie o PDF em Fontes para conferir aqui.</p>
      )}
      {page.data && (
        <pre className={ad.pageText}>{page.data.text || 'Página sem texto (imagem). Confira no PDF.'}</pre>
      )}
    </section>
  )
}
