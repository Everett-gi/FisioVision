import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import {
  api,
  type DiagramAdminView,
  type DiagramBody,
  type MapEdge,
  type MapNode,
  type NodeGroup,
  type QuestionRef,
  regionsQuery,
  type TimelineEvent,
  type TimelineUnit,
  unwrap,
} from '../../api/client'
import { MapView, TimelineView } from '../../maps/DiagramViews'
import { GROUP_LABELS, GROUPS } from '../../maps/tree'
import { UNITS } from '../../maps/when'
import { Link, useNavigate, useParams } from '../../nav'
import { formCss as css, Field, FormError } from '../../ui/forms'
import { Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'
import { SourcePage } from './ContentItemPage'
import { References } from './QuestionEditPage'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const key = ['content', 'diagrams']

export function DiagramsAdminPage() {
  const can = useAdmin()
  const client = useQueryClient()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [kind, setKind] = useState<'MAPA' | 'LINHA_DO_TEMPO'>('MAPA')
  const list = useQuery({
    queryKey: key,
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/diagrams')),
  })
  const create = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/diagrams', { body: { kind, title } })),
    onSuccess: (view) => navigate({ to: '/admin/mapas/:diagramId', params: { diagramId: view.id } }),
  })
  const generate = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/diagrams/generate')),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    create.mutate()
  }
  if (can.loading) return <Skeleton lines={6} label="Carregando" />
  if (!can.content) {
    return (
      <Notice title="Administração">
        Sua conta não tem acesso a esta área. <Link to="/">Voltar ao início</Link>
      </Notice>
    )
  }
  return (
    <div className={`${css.page} ${ad.page}`}>
      <header>
        <h1>Mapas e linhas do tempo</h1>
        <p className={ad.lead}>
          Toda ligação diz o que significa. Relação cruzada, nota de conceito e evento precisam de fonte e
          página. A hierarquia (pai e filho) organiza o mapa.
        </p>
      </header>
      <AdminNav />
      <form className={ad.new} onSubmit={submit} aria-label="Novo mapa ou linha do tempo">
        <label className={css.field}>
          <span>Tipo</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
            <option value="MAPA">Mapa mental</option>
            <option value="LINHA_DO_TEMPO">Linha do tempo</option>
          </select>
        </label>
        <Field label="Título" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        <FormError message={message(create.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={!title.trim() || create.isPending}>
            Criar
          </button>
        </div>
      </form>
      <section className={ad.new} aria-label="Gerar mapas das fichas">
        <p>
          Gera, em rascunho, um mapa de inervação por região a partir das fichas publicadas: cada nervo é o
          texto da ficha, ligado aos músculos com a página citada.
        </p>
        <div className={css.actions}>
          <button
            type="button"
            className={css.secondary}
            onClick={() => generate.mutate()}
            disabled={generate.isPending}
          >
            {generate.isPending ? 'Gerando…' : 'Gerar mapas de inervação'}
          </button>
        </div>
        {generate.data && (
          <p role="status">
            {generate.data.created} novos, {generate.data.updated} atualizados, {generate.data.unchanged} sem
            mudança.
            {generate.data.withoutFichas > 0 &&
              ` ${generate.data.withoutFichas} ${generate.data.withoutFichas === 1 ? 'região ficou' : 'regiões ficaram'} de fora: nenhuma ficha publicada com inervação citada.`}
          </p>
        )}
        <FormError message={message(generate.error)} />
      </section>
      {list.isPending && <Skeleton lines={4} label="Carregando" />}
      {list.data?.length === 0 && <p className={ad.empty}>Nada ainda.</p>}
      <ul className={ad.cards}>
        {(list.data ?? []).map((d) => (
          <li key={d.id} className={ad.cardRow}>
            <div>
              <p className={ad.cardTitle}>
                <Link to="/admin/mapas/:diagramId" params={{ diagramId: d.id }}>
                  {d.title}
                </Link>
              </p>
              <small className={ad.cardMeta}>
                {d.kind === 'MAPA' ? 'Mapa' : 'Linha do tempo'}
                {d.origin === 'FICHA' && ' · gerado das fichas'}
                {d.archived
                  ? ' · fora do ar'
                  : d.state === 'RASCUNHO'
                    ? ` · rascunho, versão ${d.number}`
                    : ' · no ar'}
                {d.state === 'RASCUNHO' && !d.ready && ' · falta completar'}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DiagramEditPage() {
  const { diagramId } = useParams('/admin/mapas/:diagramId')
  const can = useAdmin()
  const view = useQuery({
    queryKey: [...key, diagramId],
    enabled: can.content,
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/diagrams/{id}', { params: { path: { id: diagramId } } })),
  })
  if (can.loading || (can.content && view.isPending)) return <Skeleton lines={8} label="Carregando" />
  if (!can.content) return <Notice title="Administração">Sua conta não tem acesso a esta área.</Notice>
  if (view.isError || !view.data) return <Notice title="Não encontrado">{message(view.error)}</Notice>
  return <Editor view={view.data} />
}

function Editor({ view }: { view: DiagramAdminView }) {
  const client = useQueryClient()
  const [focus, setFocus] = useState<QuestionRef>()
  const done = async (data?: DiagramAdminView) => {
    if (data) client.setQueryData([...key, view.id], data)
    else await client.invalidateQueries({ queryKey: [...key, view.id] })
    await client.invalidateQueries({ queryKey: key, exact: true })
    await client.invalidateQueries({ queryKey: ['diagrams'] })
  }
  const path = { params: { path: { id: view.id } } }
  const revise = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/diagrams/{id}/revision', path)),
    onSuccess: done,
  })
  const archive = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/diagrams/{id}/archive', path)),
    onSuccess: () => done(),
  })
  const version = view.open ?? view.published
  return (
    <div className={ad.workspace}>
      <header>
        <p>
          <Link to="/admin/mapas">Mapas e linhas do tempo</Link>
        </p>
        <h1>{version?.title}</h1>
        <p>
          {view.kind === 'MAPA' ? 'Mapa' : 'Linha do tempo'}
          {view.open ? ` · rascunho, versão ${view.open.number}` : ''}
          {view.published && ` · versão ${view.published.number} no ar`}
          {view.archived && ' · fora do ar'}
        </p>
      </header>
      <div className={ad.editor}>
        <div>
          {view.open ? (
            <Draft view={view} onFocus={setFocus} onDone={done} />
          ) : (
            <div className={css.actions}>
              <button
                type="button"
                className={ui.button}
                onClick={() => revise.mutate()}
                disabled={revise.isPending}
              >
                Criar nova versão
              </button>
              {!view.archived && (
                <button
                  type="button"
                  className={css.danger}
                  onClick={() => archive.mutate()}
                  disabled={archive.isPending}
                >
                  Tirar do ar
                </button>
              )}
              <FormError message={message(revise.error) ?? message(archive.error)} />
            </div>
          )}
          {version && (
            <section className={css.section} aria-labelledby="previa">
              <h2 id="previa">{view.open ? 'Prévia do rascunho salvo' : 'No ar'}</h2>
              {view.kind === 'MAPA' ? <MapView body={version.body} /> : <TimelineView body={version.body} />}
            </section>
          )}
        </div>
        <aside>
          <SourcePage reference={focus} />
        </aside>
      </div>
    </div>
  )
}

function Draft(props: {
  view: DiagramAdminView
  onFocus: (r: QuestionRef) => void
  onDone: (v?: DiagramAdminView) => void
}) {
  const { view, onFocus, onDone } = props
  const open = view.open
  const regions = useQuery(regionsQuery)
  const initial = () => ({
    title: open?.title ?? '',
    description: open?.description ?? '',
    taxonomyId: open?.taxonomyId ?? '',
    body: open?.body ?? { nodes: [], edges: [], events: [], unit: 'ANO' as const },
  })
  const [form, setForm] = useState(initial)
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega quando o servidor devolve a versão
  useEffect(() => setForm(initial()), [open])
  const setBody = (body: Partial<DiagramBody>) => setForm((f) => ({ ...f, body: { ...f.body, ...body } }))
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/diagrams/{id}/draft', {
          params: { path: { id: view.id } },
          body: {
            title: form.title,
            description: form.description || null,
            taxonomyId: form.taxonomyId || null,
            body: form.body,
          },
        }),
      ),
    onSuccess: onDone,
  })
  const publish = useMutation({
    mutationFn: async () => {
      await save.mutateAsync()
      return unwrap(
        await api.POST('/api/v1/admin/diagrams/{id}/publish', { params: { path: { id: view.id } } }),
      )
    },
    onSuccess: onDone,
  })
  const discard = useMutation({
    mutationFn: async () =>
      unwrap(await api.DELETE('/api/v1/admin/diagrams/{id}/draft', { params: { path: { id: view.id } } })),
    onSuccess: () => onDone(),
  })
  if (!open) return null
  return (
    <form
      className={css.form}
      onSubmit={(e) => {
        e.preventDefault()
        save.mutate()
      }}
    >
      {view.origin === 'FICHA' && (
        <p className={ad.note}>
          Gerado das fichas publicadas. Confira se cada nervo e cada músculo batem com a página citada.
        </p>
      )}
      <Field
        label="Título"
        value={form.title}
        maxLength={200}
        onChange={(e) => setForm({ ...form, title: e.target.value })}
      />
      <Field
        label="Descrição (opcional)"
        value={form.description}
        maxLength={2000}
        onChange={(e) => setForm({ ...form, description: e.target.value })}
      />
      <label className={css.field}>
        <span>Região ou assunto</span>
        <select value={form.taxonomyId} onChange={(e) => setForm({ ...form, taxonomyId: e.target.value })}>
          <option value="">Nenhum</option>
          {(regions.data ?? []).map((region) => [
            <option key={region.id} value={region.id}>
              {region.name}
            </option>,
            ...region.children.map((child) => (
              <option key={child.id} value={child.id}>
                {region.name} › {child.name}
              </option>
            )),
          ])}
        </select>
      </label>
      {view.kind === 'MAPA' ? (
        <MapEditor body={form.body} setBody={setBody} onFocus={onFocus} />
      ) : (
        <TimelineEditor body={form.body} setBody={setBody} onFocus={onFocus} />
      )}
      {open.problems.length > 0 && (
        <div className={ad.warning} role="status">
          <p>Falta para publicar (no rascunho salvo):</p>
          <ul>
            {open.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <FormError message={message(save.error) ?? message(publish.error) ?? message(discard.error)} />
      <div className={css.actions}>
        <button type="submit" className={css.secondary} disabled={save.isPending}>
          {save.isPending ? 'Salvando…' : 'Salvar rascunho'}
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

function RefsBox(props: {
  refs: QuestionRef[]
  setRefs: (refs: QuestionRef[]) => void
  onFocus: (r: QuestionRef) => void
}) {
  return (
    <details className={ad.refsBox}>
      <summary>Fonte e página ({props.refs.length})</summary>
      <References refs={props.refs} setRefs={props.setRefs} onFocus={props.onFocus} />
    </details>
  )
}

function MapEditor(props: {
  body: DiagramBody
  setBody: (b: Partial<DiagramBody>) => void
  onFocus: (r: QuestionRef) => void
}) {
  const { body, setBody, onFocus } = props
  const nodes = body.nodes
  const edges = body.edges
  const setNode = (i: number, change: Partial<MapNode>) =>
    setBody({ nodes: nodes.map((n, j) => (j === i ? { ...n, ...change } : n)) })
  const setEdge = (i: number, change: Partial<MapEdge>) =>
    setBody({ edges: edges.map((e, j) => (j === i ? { ...e, ...change } : e)) })
  const nextId = (prefix: string, used: string[]) => {
    let n = used.length + 1
    while (used.includes(`${prefix}${n}`)) n++
    return `${prefix}${n}`
  }
  return (
    <>
      <fieldset className={ad.fieldBlock}>
        <legend>
          <strong>Conceitos (nós)</strong>
        </legend>
        {nodes.map((node, i) => (
          <div key={node.id || i} className={ad.itemBox}>
            <div className={ad.ref}>
              <label>
                Nome
                <input
                  value={node.label}
                  maxLength={200}
                  onChange={(e) => setNode(i, { label: e.target.value })}
                />
              </label>
              <label>
                Grupo
                <select
                  value={node.group}
                  onChange={(e) => setNode(i, { group: e.target.value as NodeGroup })}
                >
                  {GROUPS.map((g) => (
                    <option key={g} value={g}>
                      {GROUP_LABELS[g]}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ad.check}>
                <input
                  type="radio"
                  name="central"
                  checked={body.root === node.id}
                  onChange={() => setBody({ root: node.id })}
                />
                Central
              </label>
              <button
                type="button"
                className={css.secondary}
                aria-label={`Tirar o conceito ${node.label || i + 1}`}
                onClick={() =>
                  setBody({
                    nodes: nodes.filter((_, j) => j !== i),
                    edges: edges.filter((e) => e.from !== node.id && e.to !== node.id),
                  })
                }
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
            <label className={css.field}>
              <span>Nota (opcional; precisa de fonte)</span>
              <input
                value={node.note ?? ''}
                maxLength={1000}
                onChange={(e) => setNode(i, { note: e.target.value || null })}
              />
            </label>
            <RefsBox refs={node.refs} setRefs={(refs) => setNode(i, { refs })} onFocus={onFocus} />
          </div>
        ))}
        <button
          type="button"
          className={css.secondary}
          onClick={() => {
            const id = nextId(
              'n',
              nodes.map((n) => n.id),
            )
            setBody({
              nodes: [...nodes, { id, label: '', group: 'CONCEITO', refs: [] }],
              root: body.root ?? id,
            })
          }}
        >
          <Plus size={18} aria-hidden="true" /> Conceito
        </button>
      </fieldset>
      <fieldset className={ad.fieldBlock}>
        <legend>
          <strong>Ligações</strong> (toda ligação diz o que significa)
        </legend>
        {edges.map((edge, i) => (
          <div key={edge.id || i} className={ad.itemBox}>
            <div className={ad.ref}>
              <label>
                De
                <select value={edge.from} onChange={(e) => setEdge(i, { from: e.target.value })}>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label || n.id}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Significa
                <input
                  value={edge.label}
                  maxLength={120}
                  placeholder="inerva, é parte de…"
                  onChange={(e) => setEdge(i, { label: e.target.value })}
                />
              </label>
              <label>
                Para
                <select value={edge.to} onChange={(e) => setEdge(i, { to: e.target.value })}>
                  {nodes.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.label || n.id}
                    </option>
                  ))}
                </select>
              </label>
              <label className={ad.check}>
                <input
                  type="checkbox"
                  checked={edge.tree}
                  onChange={(e) => setEdge(i, { tree: e.target.checked })}
                />
                Na hierarquia
              </label>
              <button
                type="button"
                className={css.secondary}
                aria-label={`Tirar a ligação ${i + 1}`}
                onClick={() => setBody({ edges: edges.filter((_, j) => j !== i) })}
              >
                <Trash2 size={18} aria-hidden="true" />
              </button>
            </div>
            <RefsBox refs={edge.refs} setRefs={(refs) => setEdge(i, { refs })} onFocus={onFocus} />
          </div>
        ))}
        <button
          type="button"
          className={css.secondary}
          disabled={nodes.length < 2}
          onClick={() =>
            setBody({
              edges: [
                ...edges,
                {
                  id: nextId(
                    'e',
                    edges.map((e) => e.id),
                  ),
                  from: body.root ?? nodes[0]?.id ?? '',
                  to: nodes[nodes.length - 1]?.id ?? '',
                  label: '',
                  tree: true,
                  refs: [],
                },
              ],
            })
          }
        >
          <Plus size={18} aria-hidden="true" /> Ligação
        </button>
      </fieldset>
    </>
  )
}

function TimelineEditor(props: {
  body: DiagramBody
  setBody: (b: Partial<DiagramBody>) => void
  onFocus: (r: QuestionRef) => void
}) {
  const { body, setBody, onFocus } = props
  const { events, unit } = body
  const setEvents = (next: TimelineEvent[]) => setBody({ events: next })
  const last = events.at(-1)
  const set = (i: number, change: Partial<TimelineEvent>) =>
    setEvents(events.map((e, j) => (j === i ? { ...e, ...change } : e)))
  return (
    <fieldset className={ad.fieldBlock}>
      <legend>
        <strong>Eventos</strong> (cada um com fonte e página)
      </legend>
      <div className={ad.ref}>
        <label>
          Conta em
          <select value={unit} onChange={(e) => setBody({ unit: e.target.value as TimelineUnit })}>
            <option value="ANO">Anos do calendário</option>
            <option value="MES">Meses</option>
            <option value="SEMANA">Semanas</option>
            <option value="DIA">Dias</option>
          </select>
        </label>
        {unit !== 'ANO' && (
          <label>
            A partir de
            <input
              className={ad.phrase}
              value={body.since ?? ''}
              maxLength={120}
              placeholder="dia da cirurgia"
              onChange={(e) => setBody({ since: e.target.value || null })}
            />
          </label>
        )}
      </div>
      {events.map((event, i) => (
        <div key={event.id || i} className={ad.itemBox}>
          <div className={ad.ref}>
            <label>
              {UNITS[unit].one}
              <input
                type="number"
                value={event.start}
                onChange={(e) => set(i, { start: Number(e.target.value) })}
              />
            </label>
            <label>
              Até (opcional)
              <input
                type="number"
                value={event.end ?? ''}
                onChange={(e) => set(i, { end: e.target.value ? Number(e.target.value) : null })}
              />
            </label>
            <label>
              Como a fonte escreve a data
              <input
                className={ad.phrase}
                value={event.label ?? ''}
                maxLength={60}
                placeholder={unit === 'ANO' ? 'década de 1950' : 'fase inicial'}
                onChange={(e) => set(i, { label: e.target.value || null })}
              />
            </label>
            <label className={ad.check}>
              <input
                type="checkbox"
                checked={event.milestone}
                onChange={(e) => set(i, { milestone: e.target.checked })}
              />
              Marco
            </label>
            <button
              type="button"
              className={css.secondary}
              aria-label={`Tirar o evento ${event.title || i + 1}`}
              onClick={() => setEvents(events.filter((_, j) => j !== i))}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </div>
          <label className={css.field}>
            <span>Título</span>
            <input value={event.title} maxLength={200} onChange={(e) => set(i, { title: e.target.value })} />
          </label>
          <label className={css.field}>
            <span>Descrição (opcional)</span>
            <input
              value={event.description ?? ''}
              maxLength={1000}
              onChange={(e) => set(i, { description: e.target.value || null })}
            />
          </label>
          <label className={css.field}>
            <span>Assunto (opcional, para agrupar)</span>
            <input
              value={event.group ?? ''}
              maxLength={60}
              onChange={(e) => set(i, { group: e.target.value || null })}
            />
          </label>
          <RefsBox refs={event.refs} setRefs={(refs) => set(i, { refs })} onFocus={onFocus} />
        </div>
      ))}
      <button
        type="button"
        className={css.secondary}
        onClick={() =>
          setEvents([
            ...events,
            {
              id: `t${events.length + 1}-${Date.now() % 10000}`,
              start: unit === 'ANO' ? new Date().getFullYear() : (last?.end ?? last?.start ?? 0),
              title: '',
              milestone: false,
              refs: [],
            },
          ])
        }
      >
        <Plus size={18} aria-hidden="true" /> Evento
      </button>
    </fieldset>
  )
}
