import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type ItemView, type Reference, sourcesQuery, unwrap, type VersionView } from '../../api/client'
import { formCss as css, FormError } from '../../ui/forms'
import { Citation, Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { useEditorPermissions } from './EditorialPage'
import ed from './editorial.module.css'
import { FICHA_FIELDS, STATE_LABELS } from './fields'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

export function ItemPage() {
  const { itemId } = useParams({ from: '/editorial/$itemId' })
  const can = useEditorPermissions()
  const item = useQuery({
    queryKey: ['editorial', 'item', itemId],
    enabled: can.read,
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/editorial/items/{id}', { params: { path: { id: itemId } } })),
  })
  const [focus, setFocus] = useState<Reference>()

  if (can.loading || item.isPending) return <Skeleton lines={8} label="Carregando a ficha" />
  if (!can.read) return <Notice title="Área docente">Sua conta não tem acesso a esta área.</Notice>
  if (item.isError) return <Notice title="Ficha não encontrada">{message(item.error)}</Notice>

  const { open, published, conceptName } = item.data
  return (
    <div className={`${css.page} ${ed.page}`}>
      <header>
        <p>
          <Link to="/editorial" search={{}}>
            Área docente
          </Link>
        </p>
        <h1>{conceptName}</h1>
        <p>
          {open ? `${STATE_LABELS[open.state]} · versão ${open.number}` : 'Sem versão em trabalho'}
          {published && ` · versão ${published.number} publicada`}
        </p>
      </header>
      <div className={ed.editor}>
        <div>
          {open ? (
            <OpenVersion item={item.data} version={open} onFocus={setFocus} />
          ) : (
            <Start item={item.data} />
          )}
          {published && (
            <section className={css.section}>
              <h2>No ar: versão {published.number}</h2>
              <ReadOnly version={published} />
            </section>
          )}
        </div>
        <aside className={ed.aside}>
          <SourcePage reference={focus ?? open?.references[0] ?? published?.references[0]} />
        </aside>
      </div>
    </div>
  )
}

function Start({ item }: { item: ItemView }) {
  const can = useEditorPermissions()
  const client = useQueryClient()
  const revise = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/editorial/items/{id}/revision', { params: { path: { id: item.id } } })),
    onSuccess: (data) => client.setQueryData(['editorial', 'item', item.id], data),
  })
  if (!can.write || !item.published) return null
  return (
    <div className={css.actions}>
      <button type="button" className={ui.button} onClick={() => revise.mutate()} disabled={revise.isPending}>
        Criar nova versão
      </button>
      <FormError message={message(revise.error)} />
    </div>
  )
}

function OpenVersion(props: { item: ItemView; version: VersionView; onFocus: (r: Reference) => void }) {
  const { item, version, onFocus } = props
  const can = useEditorPermissions()
  const editable = version.state === 'RASCUNHO' && can.write
  return (
    <>
      {version.reviewNote && version.state === 'RASCUNHO' && (
        <p className={ed.note} role="note">
          Devolvida por {version.reviewerName}: {version.reviewNote}
        </p>
      )}
      {version.origin === 'EXTRACAO' && (
        <p className={ed.note}>
          Texto extraído automaticamente da fonte. Confira cada campo com a página antes de enviar.
        </p>
      )}
      {editable ? (
        <DraftForm item={item} version={version} onFocus={onFocus} />
      ) : (
        <ReadOnly version={version} onFocus={onFocus} />
      )}
      <Actions item={item} version={version} />
      <p className={css.hint}>
        Escrita por {version.authorName ?? 'conta excluída'}
        {version.reviewerName && version.state !== 'RASCUNHO' && `, revisada por ${version.reviewerName}`}.
      </p>
    </>
  )
}

function DraftForm(props: { item: ItemView; version: VersionView; onFocus: (r: Reference) => void }) {
  const { item, version, onFocus } = props
  const client = useQueryClient()
  const sources = useQuery(sourcesQuery)
  const [fields, setFields] = useState<Record<string, string>>(version.fields)
  const [refs, setRefs] = useState<Reference[]>(version.references)
  useEffect(() => {
    setFields(version.fields)
    setRefs(version.references)
  }, [version])
  const dirty = JSON.stringify([fields, refs]) !== JSON.stringify([version.fields, version.references])
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/editorial/items/{id}/draft', {
          params: { path: { id: item.id } },
          body: { fields, references: refs },
        }),
      ),
    onSuccess: (data) => client.setQueryData(['editorial', 'item', item.id], data),
  })
  // Enviar sempre manda o que está na tela: o que foi digitado e não salvo entra junto.
  const submit = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync()
      unwrap(await api.POST('/api/v1/editorial/items/{id}/submit', { params: { path: { id: item.id } } }))
    },
    onSuccess: () => client.invalidateQueries({ queryKey: ['editorial'] }),
  })
  const usable = (sources.data ?? []).filter((s) => s.type !== 'MODELO_3D')
  const add = (field: string) =>
    setRefs([...refs, { field, sourceId: usable[0]?.id ?? '', pageStart: 1, pageEnd: 1 }])
  const update = (index: number, change: Partial<Reference>) =>
    setRefs(refs.map((r, i) => (i === index ? { ...r, ...change } : r)))

  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      {FICHA_FIELDS.map(([key, label]) => (
        <div key={key} className={ed.fieldBlock}>
          <label htmlFor={`campo-${key}`}>
            <strong>{label}</strong>
          </label>
          <textarea
            id={`campo-${key}`}
            value={fields[key] ?? ''}
            maxLength={2000}
            onChange={(e) => setFields({ ...fields, [key]: e.target.value })}
          />
          <div className={ed.refs}>
            {refs.map(
              (ref, index) =>
                ref.field === key && (
                  // biome-ignore lint/suspicious/noArrayIndexKey: referências não têm id até serem salvas
                  <fieldset key={index} className={ed.ref} style={{ border: 0, padding: 0, margin: 0 }}>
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
      <FormError message={message(save.error) ?? message(submit.error)} />
      <div className={css.actions}>
        <button type="submit" className={css.secondary} disabled={save.isPending || !dirty}>
          {save.isPending ? 'Salvando…' : dirty ? 'Salvar rascunho' : 'Salvo'}
        </button>
        <button
          type="button"
          className={ui.button}
          onClick={() => submit.mutate()}
          disabled={submit.isPending}
        >
          Enviar para revisão
        </button>
      </div>
    </form>
  )
}

function ReadOnly({ version, onFocus }: { version: VersionView; onFocus?: (r: Reference) => void }) {
  return (
    <dl className={ed.readonly}>
      {FICHA_FIELDS.filter(([key]) => version.fields[key]).map(([key, label]) => (
        <div key={key}>
          <dt>{label}</dt>
          <dd>
            {version.fields[key]}
            {version.references
              .filter((r) => r.field === key)
              .map((r) => (
                <span key={`${r.sourceId}-${r.pageStart}`} style={{ display: 'block' }}>
                  <Citation sourceId={r.sourceId} page={r.pageStart} />
                  {onFocus && (
                    <>
                      {' '}
                      <button type="button" className={ed.inline} onClick={() => onFocus(r)}>
                        ver página
                      </button>
                    </>
                  )}
                </span>
              ))}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Actions({ item, version }: { item: ItemView; version: VersionView }) {
  const can = useEditorPermissions()
  const client = useQueryClient()
  const [note, setNote] = useState('')
  const act = useMutation({
    mutationFn: async (action: 'submit' | 'withdraw' | 'approve' | 'publish' | 'discard' | 'send-back') => {
      const params = { params: { path: { id: item.id } } }
      if (action === 'discard') return unwrap(await api.DELETE('/api/v1/editorial/items/{id}/draft', params))
      if (action === 'send-back')
        return unwrap(await api.POST('/api/v1/editorial/items/{id}/send-back', { ...params, body: { note } }))
      return unwrap(await api.POST(`/api/v1/editorial/items/{id}/${action}`, params))
    },
    onSuccess: async () => {
      setNote('')
      await client.invalidateQueries({ queryKey: ['editorial'] })
      await client.invalidateQueries({ queryKey: ['ficha'] })
    },
  })
  const state = version.state
  return (
    <section className={css.section} aria-label="Ações">
      <FormError message={message(act.error)} />
      {state === 'EM_REVISAO' && can.review && (
        <label className={css.field}>
          <span>O que precisa mudar (para devolver)</span>
          <textarea
            className={ed.noteInput}
            value={note}
            maxLength={1000}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>
      )}
      <div className={css.actions}>
        {state === 'RASCUNHO' && can.write && (
          <>
            <button
              type="button"
              className={ui.button}
              onClick={() => act.mutate('submit')}
              disabled={act.isPending}
            >
              Enviar para revisão
            </button>
            <button
              type="button"
              className={css.danger}
              onClick={() => act.mutate('discard')}
              disabled={act.isPending}
            >
              Descartar rascunho
            </button>
          </>
        )}
        {state === 'EM_REVISAO' && can.review && (
          <>
            <button
              type="button"
              className={ui.button}
              onClick={() => act.mutate('approve')}
              disabled={act.isPending}
            >
              Aprovar
            </button>
            <button
              type="button"
              className={css.secondary}
              onClick={() => act.mutate('send-back')}
              disabled={act.isPending || !note.trim()}
            >
              Devolver
            </button>
          </>
        )}
        {state === 'EM_REVISAO' && can.write && (
          <button
            type="button"
            className={css.secondary}
            onClick={() => act.mutate('withdraw')}
            disabled={act.isPending}
          >
            Retirar da revisão
          </button>
        )}
        {state === 'APROVADO' && can.publish && (
          <button
            type="button"
            className={ui.button}
            onClick={() => act.mutate('publish')}
            disabled={act.isPending}
          >
            Publicar
          </button>
        )}
      </div>
    </section>
  )
}

/** Texto da página citada, ao lado, para conferir sem abrir o PDF. */
function SourcePage({ reference }: { reference?: Reference }) {
  const page = useQuery({
    queryKey: ['source-page', reference?.sourceId, reference?.pageStart],
    enabled: Boolean(reference),
    retry: false,
    queryFn: async () =>
      unwrap(
        await api.GET('/api/v1/editorial/sources/{id}/pages/{page}', {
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
        <pre className={ed.pageText}>{page.data.text || 'Página sem texto (imagem). Confira no PDF.'}</pre>
      )}
    </section>
  )
}
