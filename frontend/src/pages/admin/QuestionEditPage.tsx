import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import {
  api,
  catalogQuery,
  type Difficulty,
  type QuestionAdminView,
  type QuestionBody,
  type QuestionRef,
  type QuestionType,
  type QuestionVersion,
  regionsQuery,
  sourcesQuery,
  unwrap,
} from '../../api/client'
import { displayName, normalize } from '../../lab/anatomy'
import { DIFFICULTIES, DIFFICULTY_LABELS, letter, move, TYPE_LABELS, TYPES } from '../../quiz/words'
import { formCss as css, FormError } from '../../ui/forms'
import { Citation, ConceptName, Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { useAdmin } from './AdminNav'
import ad from './admin.module.css'
import { SourcePage } from './ContentItemPage'
import { questionsKey } from './QuestionsPage'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const questionKey = (id: string) => ['content', 'question', id]

export function QuestionEditPage() {
  const { questionId } = useParams({ from: '/admin/questoes/$questionId' })
  const can = useAdmin()
  const question = useQuery({
    queryKey: questionKey(questionId),
    enabled: can.content,
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/questions/{id}', { params: { path: { id: questionId } } })),
  })
  const [focus, setFocus] = useState<QuestionRef>()

  if (can.loading || (can.content && question.isPending))
    return <Skeleton lines={8} label="Carregando a questão" />
  if (!can.content) return <Notice title="Administração">Sua conta não tem acesso a esta área.</Notice>
  if (question.isError) return <Notice title="Questão não encontrada">{message(question.error)}</Notice>
  if (!question.data) return <Skeleton lines={8} label="Carregando a questão" />

  const { open, published } = question.data
  return (
    <div className={`${css.page} ${ad.page}`}>
      <header>
        <p>
          <Link to="/admin/questoes" search={{}}>
            Questões
          </Link>
        </p>
        <h1>{open ? 'Editar questão' : 'Questão'}</h1>
        <p className={ad.lead}>
          {open ? `Rascunho · versão ${open.number}` : 'Sem rascunho'}
          {published && ` · versão ${published.number} publicada`}
          {question.data.archived && ' · fora do ar'}
          {question.data.origin === 'FICHA' && ' · gerada da ficha'}
          {question.data.attempts > 0 &&
            ` · usada em ${question.data.attempts} ${question.data.attempts === 1 ? 'tentativa' : 'tentativas'}`}
        </p>
      </header>
      <div className={ad.editor}>
        <div>
          {open ? (
            <Draft question={question.data} version={open} onFocus={setFocus} />
          ) : (
            <Actions question={question.data} />
          )}
          {published && (
            <section className={css.section}>
              <h2>No ar: versão {published.number}</h2>
              <Preview version={published} />
              {open && (
                <p className={css.hint}>
                  A versão no ar continua valendo até você publicar o rascunho. Tentativa já começada usa
                  sempre a versão que mostrou.
                </p>
              )}
            </section>
          )}
        </div>
        <aside>
          <SourcePage reference={focus ?? open?.references[0] ?? published?.references[0]} />
        </aside>
      </div>
    </div>
  )
}

function Actions({ question }: { question: QuestionAdminView }) {
  const client = useQueryClient()
  const done = async (data?: QuestionAdminView) => {
    if (data) client.setQueryData(questionKey(question.id), data)
    else await client.invalidateQueries({ queryKey: questionKey(question.id) })
    await client.invalidateQueries({ queryKey: questionsKey })
    await client.invalidateQueries({ queryKey: ['quiz'] })
  }
  const path = { params: { path: { id: question.id } } }
  const revise = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/questions/{id}/revision', path)),
    onSuccess: done,
  })
  const archive = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/questions/{id}/archive', path)),
    onSuccess: () => done(),
  })
  const restore = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/questions/{id}/restore', path)),
    onSuccess: () => done(),
  })
  return (
    <div className={css.actions}>
      <button type="button" className={ui.button} onClick={() => revise.mutate()} disabled={revise.isPending}>
        Criar nova versão
      </button>
      {question.archived ? (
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
  type: QuestionType
  body: QuestionBody
  conceptId?: string | null
  taxonomyId?: string | null
  difficulty?: Difficulty | null
  references: QuestionRef[]
}

const formOf = (version: QuestionVersion): Form => ({
  type: version.type,
  body: version.body,
  conceptId: version.conceptId ?? null,
  taxonomyId: version.taxonomyId ?? null,
  difficulty: version.difficulty ?? null,
  references: version.references,
})

function Draft(props: {
  question: QuestionAdminView
  version: QuestionVersion
  onFocus: (r: QuestionRef) => void
}) {
  const { question, version, onFocus } = props
  const client = useQueryClient()
  const [form, setForm] = useState<Form>(() => formOf(version))
  useEffect(() => setForm(formOf(version)), [version])
  const dirty = JSON.stringify(form) !== JSON.stringify(formOf(version))
  const body = form.body
  const setBody = (change: Partial<QuestionBody>) => setForm({ ...form, body: { ...body, ...change } })
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/questions/{id}/draft', {
          params: { path: { id: question.id } },
          body: form,
        }),
      ),
    onSuccess: async (data) => {
      client.setQueryData(questionKey(question.id), data)
      await client.invalidateQueries({ queryKey: questionsKey })
    },
  })
  const publish = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync()
      return unwrap(await api.POST('/api/v1/admin/questions/publish', { body: { ids: [question.id] } }))
    },
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: questionKey(question.id) })
      await client.invalidateQueries({ queryKey: questionsKey })
      await client.invalidateQueries({ queryKey: ['quiz'] })
    },
  })
  const discard = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.DELETE('/api/v1/admin/questions/{id}/draft', { params: { path: { id: question.id } } }),
      ),
    onSuccess: async () => {
      await client.invalidateQueries({ queryKey: questionsKey })
      await client.invalidateQueries({ queryKey: questionKey(question.id) })
    },
  })

  if (discard.isSuccess && !question.published) {
    return (
      <p>
        Rascunho descartado.{' '}
        <Link to="/admin/questoes" search={{}}>
          Voltar às questões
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
      {question.origin === 'FICHA' && (
        <p className={ad.note}>
          Gerada das fichas publicadas. Confira se só uma alternativa é certa para esta estrutura: duas fichas
          podem descrever a mesma coisa com palavras diferentes.
        </p>
      )}
      <label className={css.field}>
        <span>Tipo</span>
        <select
          value={form.type}
          onChange={(e) => setForm({ ...form, type: e.target.value as QuestionType })}
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </select>
      </label>
      <div className={ad.fieldBlock}>
        <label htmlFor="enunciado">
          <strong>{form.type === 'VERDADEIRO_FALSO' ? 'Afirmação' : 'Enunciado'}</strong>
        </label>
        <textarea
          id="enunciado"
          value={body.stem}
          maxLength={2000}
          onChange={(e) => setBody({ stem: e.target.value })}
        />
      </div>

      <TypeEditor type={form.type} body={body} setBody={setBody} />

      <div className={ad.fieldBlock}>
        <label htmlFor="explicacao">
          <strong>Explicação geral</strong> (opcional, aparece na correção)
        </label>
        <textarea
          id="explicacao"
          value={body.explanation ?? ''}
          maxLength={1000}
          onChange={(e) => setBody({ explanation: e.target.value || null })}
        />
      </div>

      <Place form={form} setForm={setForm} />
      <References
        refs={form.references}
        setRefs={(references) => setForm({ ...form, references })}
        onFocus={onFocus}
      />

      {version.problems.length > 0 && !dirty && (
        <div className={ad.warning} role="status">
          <p>Falta para publicar:</p>
          <ul>
            {version.problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <FormError message={message(save.error) ?? message(publish.error) ?? message(discard.error)} />
      {publish.isSuccess && <p role="status">Publicada.</p>}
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

/** A parte do formulário que muda com o tipo: alternativas, itens, pares, verdadeiro ou falso, respostas aceitas. */
function TypeEditor(props: {
  type: QuestionType
  body: QuestionBody
  setBody: (change: Partial<QuestionBody>) => void
}) {
  const { type, body, setBody } = props
  const choices = body.choices
  const setChoice = (index: number, change: Partial<QuestionBody['choices'][number]>) =>
    setBody({
      choices: choices.map((c, i) =>
        i === index
          ? { ...c, ...change }
          : type === 'ESCOLHA_UNICA' && change.correct
            ? { ...c, correct: false }
            : c,
      ),
    })

  if (type === 'VERDADEIRO_FALSO') {
    return (
      <fieldset className={ad.fieldBlock}>
        <legend>
          <strong>A afirmação é</strong>
        </legend>
        {[true, false].map((truth) => (
          <label key={String(truth)} className={ad.check}>
            <input
              type="radio"
              name="verdade"
              checked={body.statementTrue === truth}
              onChange={() => setBody({ statementTrue: truth })}
            />
            {truth ? 'Verdadeira' : 'Falsa'}
          </label>
        ))}
      </fieldset>
    )
  }
  if (type === 'RESPOSTA_CURTA') {
    const accepted = body.accepted.length ? body.accepted : ['']
    return (
      <fieldset className={ad.fieldBlock}>
        <legend>
          <strong>Respostas aceitas</strong> (acento, maiúscula e pontuação não contam)
        </legend>
        {accepted.map((text, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          <div key={i} className={ad.ref}>
            <input
              aria-label={`Resposta aceita ${i + 1}`}
              value={text}
              maxLength={200}
              onChange={(e) => setBody({ accepted: accepted.map((a, j) => (j === i ? e.target.value : a)) })}
            />
            <button
              type="button"
              className={css.secondary}
              aria-label={`Tirar a resposta ${i + 1}`}
              onClick={() => setBody({ accepted: accepted.filter((_, j) => j !== i) })}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className={css.secondary}
          onClick={() => setBody({ accepted: [...accepted, ''] })}
        >
          <Plus size={18} aria-hidden="true" /> Outra resposta aceita
        </button>
      </fieldset>
    )
  }
  if (type === 'ASSOCIACAO') {
    return (
      <fieldset className={ad.fieldBlock}>
        <legend>
          <strong>Pares</strong> (a direita aparece embaralhada para quem responde)
        </legend>
        {body.pairs.map((pair, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
          <div key={i} className={ad.ref}>
            <input
              aria-label={`Esquerda do par ${i + 1}`}
              placeholder="Esquerda"
              value={pair.left}
              maxLength={2000}
              onChange={(e) =>
                setBody({ pairs: body.pairs.map((p, j) => (j === i ? { ...p, left: e.target.value } : p)) })
              }
            />
            <input
              aria-label={`Direita do par ${i + 1}`}
              placeholder="Direita"
              value={pair.right}
              maxLength={2000}
              onChange={(e) =>
                setBody({ pairs: body.pairs.map((p, j) => (j === i ? { ...p, right: e.target.value } : p)) })
              }
            />
            <button
              type="button"
              className={css.secondary}
              aria-label={`Tirar o par ${i + 1}`}
              onClick={() => setBody({ pairs: body.pairs.filter((_, j) => j !== i) })}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className={css.secondary}
          disabled={body.pairs.length >= 10}
          onClick={() => setBody({ pairs: [...body.pairs, { key: '', left: '', right: '' }] })}
        >
          <Plus size={18} aria-hidden="true" /> Par
        </button>
      </fieldset>
    )
  }
  const ordering = type === 'ORDENACAO'
  return (
    <fieldset className={ad.fieldBlock}>
      <legend>
        <strong>{ordering ? 'Itens, na ordem certa' : 'Alternativas'}</strong>
        {ordering && ' (aparecem embaralhados para quem responde)'}
      </legend>
      {choices.map((choice, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
        <div key={i} className={ad.choiceRow}>
          <span aria-hidden="true">{ordering ? `${i + 1}.` : letter(i)}</span>
          <input
            aria-label={`${ordering ? 'Item' : 'Alternativa'} ${ordering ? i + 1 : letter(i)}`}
            value={choice.text}
            maxLength={2000}
            onChange={(e) => setChoice(i, { text: e.target.value })}
          />
          {!ordering && (
            <label className={ad.check}>
              <input
                type={type === 'ESCOLHA_UNICA' ? 'radio' : 'checkbox'}
                name="certa"
                checked={choice.correct}
                onChange={(e) => setChoice(i, { correct: e.target.checked })}
              />
              Certa
            </label>
          )}
          <button
            type="button"
            className={css.secondary}
            aria-label={`Subir ${ordering ? 'o item' : 'a alternativa'} ${i + 1}`}
            disabled={i === 0}
            onClick={() => setBody({ choices: move(choices, i, -1) })}
          >
            <ArrowUp size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={css.secondary}
            aria-label={`Descer ${ordering ? 'o item' : 'a alternativa'} ${i + 1}`}
            disabled={i === choices.length - 1}
            onClick={() => setBody({ choices: move(choices, i, 1) })}
          >
            <ArrowDown size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={css.secondary}
            aria-label={`Tirar ${ordering ? 'o item' : 'a alternativa'} ${i + 1}`}
            onClick={() => setBody({ choices: choices.filter((_, j) => j !== i) })}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
          {!ordering && (
            <input
              className={ad.choiceNote}
              aria-label={`Explicação da alternativa ${letter(i)} (opcional)`}
              placeholder="Por que está certa ou errada (opcional)"
              value={choice.explanation ?? ''}
              maxLength={1000}
              onChange={(e) => setChoice(i, { explanation: e.target.value || null })}
            />
          )}
        </div>
      ))}
      <button
        type="button"
        className={css.secondary}
        disabled={choices.length >= 10}
        onClick={() => setBody({ choices: [...choices, { key: '', text: '', correct: false }] })}
      >
        <Plus size={18} aria-hidden="true" /> {ordering ? 'Item' : 'Alternativa'}
      </button>
    </fieldset>
  )
}

/** Onde a questão entra nos filtros: região ou assunto, estrutura e dificuldade. */
function Place({ form, setForm }: { form: Form; setForm: (form: Form) => void }) {
  const regions = useQuery(regionsQuery)
  const catalog = useQuery(catalogQuery)
  const [query, setQuery] = useState('')
  const concept = catalog.data?.concepts.find((c) => c.id === form.conceptId)
  const matches = useMemo(() => {
    const words = normalize(query).split(/\s+/).filter(Boolean)
    if (!words.length) return []
    return (catalog.data?.concepts ?? [])
      .filter((c) => {
        const names = normalize(
          [c.portugueseName?.name, c.latinName, c.englishName].filter(Boolean).join(' '),
        )
        return words.every((w) => names.includes(w))
      })
      .slice(0, 8)
  }, [catalog.data, query])
  return (
    <fieldset className={ad.fieldBlock}>
      <legend>
        <strong>Filtros</strong>
      </legend>
      <label className={css.field}>
        <span>Região ou assunto</span>
        <select
          value={form.taxonomyId ?? ''}
          onChange={(e) => setForm({ ...form, taxonomyId: e.target.value || null })}
        >
          <option value="">Pela estrutura, ou nenhum</option>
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
      <div className={css.field}>
        <span id="estrutura-rotulo">Estrutura (opcional; abre o laboratório 3D na correção)</span>
        {concept ? (
          <p>
            <strong>
              <ConceptName concept={concept} />
            </strong>{' '}
            <button type="button" className={ad.inline} onClick={() => setForm({ ...form, conceptId: null })}>
              tirar
            </button>
          </p>
        ) : (
          <>
            <input
              type="search"
              aria-labelledby="estrutura-rotulo"
              value={query}
              placeholder="deltoide, tibialis, rádio"
              onChange={(e) => setQuery(e.target.value)}
            />
            {matches.length > 0 && (
              <ul className={ad.matches}>
                {matches.map((c) => (
                  <li key={c.id}>
                    <button
                      type="button"
                      className={ad.match}
                      onClick={() => {
                        setForm({ ...form, conceptId: c.id })
                        setQuery('')
                      }}
                    >
                      <ConceptName concept={c} />
                      {displayName(c).lang !== 'pt-BR' && <small> sem nome em português citado</small>}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <label className={css.field}>
        <span>Dificuldade</span>
        <select
          value={form.difficulty ?? ''}
          onChange={(e) => setForm({ ...form, difficulty: (e.target.value || null) as Difficulty | null })}
        >
          <option value="">Sem dificuldade marcada</option>
          {DIFFICULTIES.map((d) => (
            <option key={d} value={d}>
              {DIFFICULTY_LABELS[d]}
            </option>
          ))}
        </select>
      </label>
    </fieldset>
  )
}

function References(props: {
  refs: QuestionRef[]
  setRefs: (refs: QuestionRef[]) => void
  onFocus: (r: QuestionRef) => void
}) {
  const { refs, setRefs, onFocus } = props
  const sources = useQuery(sourcesQuery)
  const usable = (sources.data ?? []).filter((s) => s.type !== 'MODELO_3D')
  const update = (index: number, change: Partial<QuestionRef>) =>
    setRefs(refs.map((r, i) => (i === index ? { ...r, ...change } : r)))
  return (
    <fieldset className={ad.fieldBlock}>
      <legend>
        <strong>Fonte da resposta</strong> (obrigatória para publicar)
      </legend>
      {refs.map((ref, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: referências não têm id até serem salvas
        <div key={index} className={ad.ref}>
          <label>
            Fonte
            <select value={ref.sourceId} onChange={(e) => update(index, { sourceId: e.target.value })}>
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
            aria-label="Tirar esta fonte"
            onClick={() => setRefs(refs.filter((_, i) => i !== index))}
          >
            <Trash2 size={18} aria-hidden="true" />
          </button>
        </div>
      ))}
      <button
        type="button"
        className={css.secondary}
        disabled={!usable.length}
        onClick={() => setRefs([...refs, { sourceId: usable[0]?.id ?? '', pageStart: 1, pageEnd: 1 }])}
      >
        <Plus size={18} aria-hidden="true" /> Fonte
      </button>
    </fieldset>
  )
}

/** A versão publicada, como o dono conferiu: gabarito marcado e fonte. */
function Preview({ version }: { version: QuestionVersion }) {
  const { body } = version
  return (
    <div className={ad.readonly}>
      <p>
        <small>{TYPE_LABELS[version.type]}</small>
      </p>
      <p>
        <strong>{body.stem}</strong>
      </p>
      {version.type === 'VERDADEIRO_FALSO' && <p>{body.statementTrue ? 'Verdadeira' : 'Falsa'}</p>}
      {body.choices.length > 0 && (
        <ol>
          {body.choices.map((c, i) => (
            <li key={c.key}>
              {version.type === 'ORDENACAO' ? `${i + 1}.` : `${letter(i)}.`} {c.text}
              {c.correct && <strong> (certa)</strong>}
              {c.explanation && <small> · {c.explanation}</small>}
            </li>
          ))}
        </ol>
      )}
      {body.pairs.length > 0 && (
        <ul>
          {body.pairs.map((p) => (
            <li key={p.key}>
              {p.left} → {p.right}
            </li>
          ))}
        </ul>
      )}
      {body.accepted.length > 0 && <p>Aceita: {body.accepted.join('; ')}</p>}
      {body.explanation && <p>{body.explanation}</p>}
      <p>
        {version.references.map((r) => (
          <span key={`${r.sourceId}-${r.pageStart}`} className={ad.citeLine}>
            <Citation sourceId={r.sourceId} page={r.pageStart} />
          </span>
        ))}
      </p>
    </div>
  )
}
