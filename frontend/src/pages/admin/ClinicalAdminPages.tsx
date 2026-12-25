import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ShieldCheck } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import {
  api,
  type ClinicalAdminView,
  type ClinicalBody,
  type ClinicalKind,
  type ClinicalVersion,
  type QuestionRef,
  regionsQuery,
  unwrap,
} from '../../api/client'
import { Rubric, StepCard } from '../../clinical/CasePages'
import cl from '../../clinical/Clinical.module.css'
import { ProtocolContent } from '../../clinical/ProtocolPages'
import { CitedList, EducationalNotice } from '../../clinical/parts'
import { openSteps } from '../../clinical/words'
import { Link, useNavigate, useParams } from '../../nav'
import { when } from '../../quiz/words'
import { formCss as css, Field, FormError } from '../../ui/forms'
import { Citation, Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'
import { CaseEditor, LinksEditor, ProtocolEditor, SuggestedSource } from './ClinicalEditors'
import { SourcePage } from './ContentItemPage'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const listKey = (kind: ClinicalKind) => ['content', 'clinical', kind]
const itemKey = (id: string) => ['content', 'clinical-item', id]
const refKey = (r: QuestionRef) => `${r.sourceId}|${r.pageStart}|${r.pageEnd}`

const WORDS = {
  CASO: {
    title: 'Casos clínicos',
    lead: 'Caso é fictício ou tirado de relato publicado e citado. Nunca escreva dado de paciente real.',
    create: 'Criar caso',
    field: 'Título do caso novo',
  },
  PROTOCOLO: {
    title: 'Protocolos de exercícios',
    lead: 'Cada parâmetro cita a página da diretriz. O que a fonte não diz, marque que ela não diz.',
    create: 'Criar protocolo',
    field: 'Título do protocolo novo',
  },
} as const

export const CasesAdminPage = () => <ClinicalList kind="CASO" />
export const ProtocolsAdminPage = () => <ClinicalList kind="PROTOCOLO" />

function ItemLink({ kind, id, title }: { kind: ClinicalKind; id: string; title: string }) {
  return kind === 'CASO' ? (
    <Link to="/admin/casos/:itemId" params={{ itemId: id }}>
      {title}
    </Link>
  ) : (
    <Link to="/admin/protocolos/:itemId" params={{ itemId: id }}>
      {title}
    </Link>
  )
}

function ClinicalList({ kind }: { kind: ClinicalKind }) {
  const can = useAdmin()
  const navigate = useNavigate()
  const words = WORDS[kind]
  const [title, setTitle] = useState('')
  const list = useQuery({
    queryKey: listKey(kind),
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/clinical', { params: { query: { kind } } })),
  })
  const create = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/clinical', { body: { kind, title } })),
    onSuccess: (view) =>
      kind === 'CASO'
        ? navigate({ to: '/admin/casos/:itemId', params: { itemId: view.id } })
        : navigate({ to: '/admin/protocolos/:itemId', params: { itemId: view.id } }),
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
        <h1>{words.title}</h1>
        <p className={ad.lead}>
          {words.lead} Só vai ao ar com a revisão registrada: quem conferiu, quando e com quais páginas.
        </p>
      </header>
      <AdminNav />
      <form className={ad.new} onSubmit={submit} aria-label={words.create}>
        <Field label={words.field} value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
        <FormError message={message(create.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={!title.trim() || create.isPending}>
            {words.create}
          </button>
        </div>
      </form>
      {list.isPending && <Skeleton lines={4} label="Carregando" />}
      {list.isError && <FormError message="Não consegui carregar a lista." />}
      {list.data?.length === 0 && <p className={ad.empty}>Nada ainda.</p>}
      <ul className={ad.cards}>
        {(list.data ?? []).map((item) => (
          <li key={item.id} className={ad.cardRow}>
            <div>
              <p className={ad.cardTitle}>
                <ItemLink kind={kind} id={item.id} title={item.title} />
              </p>
              <small className={ad.cardMeta}>
                {item.archived
                  ? 'fora do ar'
                  : item.state !== 'RASCUNHO'
                    ? `versão ${item.number} no ar`
                    : `rascunho, versão ${item.number} · ${
                        item.reviewed
                          ? 'revisão registrada, falta publicar'
                          : item.ready
                            ? 'completo, falta a revisão'
                            : 'falta completar'
                      }`}
                {item.state === 'RASCUNHO' &&
                  item.publishedNumber &&
                  ` · versão ${item.publishedNumber} no ar`}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function CaseEditPage() {
  const { itemId } = useParams('/admin/casos/:itemId')
  return <Loader id={itemId} />
}

export function ProtocolEditPage() {
  const { itemId } = useParams('/admin/protocolos/:itemId')
  return <Loader id={itemId} />
}

function Loader({ id }: { id: string }) {
  const can = useAdmin()
  const view = useQuery({
    queryKey: itemKey(id),
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/clinical/{id}', { params: { path: { id } } })),
  })
  if (can.loading || (can.content && view.isPending)) return <Skeleton lines={8} label="Carregando" />
  if (!can.content) return <Notice title="Administração">Sua conta não tem acesso a esta área.</Notice>
  if (view.isError || !view.data) return <Notice title="Não encontrado">{message(view.error)}</Notice>
  return <Editor view={view.data} />
}

function Editor({ view }: { view: ClinicalAdminView }) {
  const client = useQueryClient()
  const [dirty, setDirty] = useState(false)
  const words = WORDS[view.kind]
  const done = async (data?: ClinicalAdminView) => {
    if (data) client.setQueryData(itemKey(view.id), data)
    else await client.invalidateQueries({ queryKey: itemKey(view.id) })
    await client.invalidateQueries({ queryKey: listKey(view.kind) })
    await client.invalidateQueries({ queryKey: [view.kind === 'CASO' ? 'cases' : 'protocols'] })
  }
  const version = view.open ?? view.published
  return (
    <div className={ad.workspace}>
      <header>
        <p>
          {view.kind === 'CASO' ? (
            <Link to="/admin/casos">{words.title}</Link>
          ) : (
            <Link to="/admin/protocolos">{words.title}</Link>
          )}
        </p>
        <h1>{version?.title}</h1>
        <p>
          {view.open ? `Rascunho, versão ${view.open.number}` : 'Sem rascunho'}
          {view.published && ` · versão ${view.published.number} no ar`}
          {view.archived && ' · fora do ar'}
        </p>
      </header>
      <EducationalNotice text={view.notice} />
      <div className={cl.editor}>
        {view.open ? (
          <>
            <Draft view={view} open={view.open} onDirty={setDirty} onDone={done} />
            <Review
              key={`${view.open.number}-${view.open.updatedAt}`}
              view={view}
              open={view.open}
              dirty={dirty}
              onDone={done}
            />
          </>
        ) : (
          <Actions view={view} onDone={done} />
        )}
        <History view={view} />
        {version && (
          <section className={css.section} aria-labelledby="previa">
            <h2 id="previa">{view.open ? 'Prévia do rascunho salvo' : 'No ar'}</h2>
            <Preview version={version} />
          </section>
        )}
      </div>
    </div>
  )
}

function Preview({ version }: { version: ClinicalVersion }) {
  const { case: caseBody, protocol } = version.body
  if (protocol) return <ProtocolContent body={protocol} />
  if (!caseBody) return null
  return (
    <>
      <Rubric />
      {openSteps(caseBody).map((step) => (
        <StepCard key={step.id} step={step} />
      ))}
      {caseBody.closing.length > 0 && (
        <div>
          <h3>O que fica deste caso</h3>
          <CitedList items={caseBody.closing} />
        </div>
      )}
    </>
  )
}

function Actions({ view, onDone }: { view: ClinicalAdminView; onDone: (v?: ClinicalAdminView) => void }) {
  const path = { params: { path: { id: view.id } } }
  const revise = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/clinical/{id}/revision', path)),
    onSuccess: onDone,
  })
  const archive = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/clinical/{id}/archive', path)),
    onSuccess: () => onDone(),
  })
  const restore = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/clinical/{id}/restore', path)),
    onSuccess: () => onDone(),
  })
  return (
    <div className={css.actions}>
      <button type="button" className={ui.button} onClick={() => revise.mutate()} disabled={revise.isPending}>
        Criar nova versão
      </button>
      {view.archived ? (
        <button
          type="button"
          className={css.secondary}
          onClick={() => restore.mutate()}
          disabled={restore.isPending}
        >
          Voltar ao ar
        </button>
      ) : (
        <button
          type="button"
          className={css.danger}
          onClick={() => archive.mutate()}
          disabled={archive.isPending}
        >
          Tirar do ar
        </button>
      )}
      <FormError message={message(revise.error) ?? message(archive.error) ?? message(restore.error)} />
    </div>
  )
}

interface Form {
  title: string
  summary: string
  objective: string
  taxonomyId: string
  body: ClinicalBody
}

const formOf = (open: ClinicalVersion): Form => ({
  title: open.title,
  summary: open.summary ?? '',
  objective: open.objective ?? '',
  taxonomyId: open.taxonomyId ?? '',
  body: open.body,
})

function Draft(props: {
  view: ClinicalAdminView
  open: ClinicalVersion
  onDirty: (dirty: boolean) => void
  onDone: (v?: ClinicalAdminView) => void
}) {
  const { view, open, onDirty, onDone } = props
  const navigate = useNavigate()
  const regions = useQuery(regionsQuery)
  const [form, setForm] = useState<Form>(() => formOf(open))
  useEffect(() => setForm(formOf(open)), [open])
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(open))
  useEffect(() => onDirty(dirty), [dirty, onDirty])
  const setBody = (body: Partial<ClinicalBody>) => setForm((f) => ({ ...f, body: { ...f.body, ...body } }))
  const path = { params: { path: { id: view.id } } }
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/clinical/{id}/draft', {
          ...path,
          body: {
            title: form.title,
            summary: form.summary || null,
            objective: form.objective || null,
            taxonomyId: form.taxonomyId || null,
            body: form.body,
          },
        }),
      ),
    onSuccess: onDone,
  })
  const discard = useMutation({
    mutationFn: async () => unwrap(await api.DELETE('/api/v1/admin/clinical/{id}/draft', path)),
    onSuccess: async () => {
      // Nunca publicado: some inteiro com o rascunho, e não há mais o que mostrar aqui.
      if (!view.published) await navigate({ to: view.kind === 'CASO' ? '/admin/casos' : '/admin/protocolos' })
      onDone()
    },
  })
  const { case: caseBody, protocol, links } = form.body
  const suggested = protocol?.guidelineId ?? open.citations[open.citations.length - 1]?.ref.sourceId
  return (
    <SuggestedSource.Provider value={suggested}>
      <form
        className={css.form}
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <p className={ad.note}>
          Escreva com suas palavras e cite a página: o app resume a fonte, não copia trecho longo.
        </p>
        <Field
          label="Título"
          value={form.title}
          maxLength={200}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
        <Field
          label="Resumo (opcional, aparece na lista)"
          value={form.summary}
          maxLength={1000}
          onChange={(e) => setForm({ ...form, summary: e.target.value })}
        />
        <Field
          label="Objetivo de estudo (opcional)"
          value={form.objective}
          maxLength={1000}
          onChange={(e) => setForm({ ...form, objective: e.target.value })}
        />
        <label className={css.field}>
          <span>Região ou assunto</span>
          <select
            className={cl.input}
            value={form.taxonomyId}
            onChange={(e) => setForm({ ...form, taxonomyId: e.target.value })}
          >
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
        {caseBody && <CaseEditor body={caseBody} setBody={(next) => setBody({ case: next })} />}
        {protocol && <ProtocolEditor body={protocol} setBody={(next) => setBody({ protocol: next })} />}
        <LinksEditor itemId={view.id} links={links} setLinks={(next) => setBody({ links: next })} />
        {open.problems.length > 0 && !dirty && (
          <div className={ad.warning} role="status">
            <p>Falta para a revisão:</p>
            <ul>
              {open.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </div>
        )}
        <FormError message={message(save.error) ?? message(discard.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={save.isPending || !dirty}>
            {save.isPending ? 'Salvando…' : dirty ? 'Salvar rascunho' : 'Salvo'}
          </button>
          <button
            type="button"
            className={css.danger}
            onClick={() => discard.mutate()}
            disabled={discard.isPending}
          >
            Descartar rascunho
          </button>
          {dirty && open.review && (
            <p className={css.hint}>
              Salvar esta mudança apaga a revisão registrada: será preciso conferir de novo.
            </p>
          )}
        </div>
      </form>
    </SuggestedSource.Provider>
  )
}

/** A revisão: cada página citada, com o que ela sustenta, marcada uma a uma. Só então dá para publicar. */
function Review(props: {
  view: ClinicalAdminView
  open: ClinicalVersion
  dirty: boolean
  onDone: (v?: ClinicalAdminView) => void
}) {
  const { view, open, dirty, onDone } = props
  const [page, setPage] = useState<string>()
  const [checked, setChecked] = useState<Set<string>>(new Set())
  const [noRealPerson, setNoRealPerson] = useState(false)
  const [note, setNote] = useState('')
  // A revisão da IA vale para publicar, mas o dono pode conferir ele mesmo: aí o selo passa a ser o dele.
  const [redo, setRedo] = useState(false)
  const path = { params: { path: { id: view.id } } }
  const review = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/admin/clinical/{id}/review', {
          ...path,
          body: {
            checked: open.citations.map((c) => c.ref).filter((r) => checked.has(refKey(r))),
            noRealPerson,
            note: note || null,
          },
        }),
      ),
    onSuccess: (data) => {
      setRedo(false)
      onDone(data)
    },
  })
  const publish = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/clinical/{id}/publish', path)),
    onSuccess: onDone,
  })
  const isCase = view.kind === 'CASO'
  const complete = open.problems.length === 0
  const all = open.citations.every((c) => checked.has(refKey(c.ref))) && (!isCase || noRealPerson)
  const toggle = (key: string) =>
    setChecked((old) => {
      const next = new Set(old)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  return (
    <section className={css.section} aria-labelledby="revisao">
      <h2 id="revisao">Revisão</h2>
      {open.review && !redo ? (
        <>
          <div className={css.done} role="status">
            <p>
              <ShieldCheck size={18} aria-hidden="true" /> Revisão registrada por {open.review.reviewer} em{' '}
              {when(open.review.reviewedAt)}, com {open.review.sources.length}{' '}
              {open.review.sources.length === 1 ? 'página conferida' : 'páginas conferidas'}.
            </p>
          </div>
          {open.review.method === 'IA' && (
            <p>
              Quem estuda vai ler: “Conferido por inteligência artificial com as fontes. Nenhum profissional
              de saúde revisou.” Se você conferir as páginas, o selo passa a dizer que foi você.
            </p>
          )}
          {dirty && <p>Há mudança não salva. Salve ou recarregue a página antes de publicar.</p>}
          <FormError message={message(publish.error)} />
          <div className={css.actions}>
            <button
              type="button"
              className={ui.button}
              onClick={() => publish.mutate()}
              disabled={publish.isPending || dirty}
            >
              Publicar versão {open.number}
            </button>
            {open.review.method === 'IA' && (
              <button type="button" className={css.secondary} onClick={() => setRedo(true)} disabled={dirty}>
                Conferir eu mesmo
              </button>
            )}
          </div>
        </>
      ) : !complete || dirty ? (
        <p>
          {dirty
            ? 'Salve o rascunho para conferir as páginas.'
            : 'Complete o rascunho. Depois, cada página citada aparece aqui para você conferir.'}
        </p>
      ) : (
        <>
          <p>
            Abra cada página e marque se ela diz mesmo o que está escrito. Ficam registrados seu nome, a data
            e a lista de páginas. Se você mudar o rascunho depois, a revisão cai.
          </p>
          <ul className={cl.checks}>
            {open.citations.map((c) => {
              const key = refKey(c.ref)
              return (
                <li key={key}>
                  <label className={ad.check}>
                    <input type="checkbox" checked={checked.has(key)} onChange={() => toggle(key)} />
                    <span>
                      Conferi:{' '}
                      <Citation sourceId={c.ref.sourceId} page={c.ref.pageStart} end={c.ref.pageEnd} />
                    </span>
                  </label>
                  <ul>
                    {c.uses.map((use) => (
                      <li key={use}>{use}</li>
                    ))}
                  </ul>
                  <div>
                    <button
                      type="button"
                      className={css.secondary}
                      aria-expanded={page === key}
                      onClick={() => setPage(page === key ? undefined : key)}
                    >
                      {page === key ? 'Fechar página' : 'Ver página'}
                    </button>
                  </div>
                  {page === key && <SourcePage reference={c.ref} />}
                </li>
              )
            })}
          </ul>
          {isCase && (
            <label className={ad.check}>
              <input
                type="checkbox"
                checked={noRealPerson}
                onChange={(e) => setNoRealPerson(e.target.checked)}
              />
              Este caso não tem nada que identifique uma pessoa real
            </label>
          )}
          <label className={css.field}>
            <span>Observação da revisão (opcional)</span>
            <textarea
              className={cl.input}
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <FormError message={message(review.error)} />
          <div className={css.actions}>
            <button
              type="button"
              className={ui.button}
              onClick={() => review.mutate()}
              disabled={!all || review.isPending}
            >
              Registrar revisão
            </button>
            {!all && <span className={css.hint}>Marque tudo para registrar.</span>}
          </div>
        </>
      )}
    </section>
  )
}

/** As revisões de todas as versões que já foram ao ar. */
function History({ view }: { view: ClinicalAdminView }) {
  const past = view.reviews.filter((r) => r.number !== view.open?.number)
  if (past.length === 0) return null
  return (
    <section className={css.section} aria-labelledby="historico">
      <h2 id="historico">Revisões registradas</h2>
      <ul className={css.rows}>
        {past.map((r) => (
          <li key={r.number}>
            <details>
              <summary>
                Versão {r.number}: {r.reviewer}, {when(r.reviewedAt)}
              </summary>
              <ul>
                {r.sources.map((s) => (
                  <li key={`${s.sourceId}-${s.pageStart}-${s.pageEnd}`}>
                    <Citation sourceId={s.sourceId} page={s.pageStart} end={s.pageEnd} />
                  </li>
                ))}
              </ul>
              {r.note && <p>{r.note}</p>}
            </details>
          </li>
        ))}
      </ul>
    </section>
  )
}
