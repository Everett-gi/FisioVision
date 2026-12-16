import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { ArrowDown, ArrowUp, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { api, type QuizAdminView, unwrap } from '../../api/client'
import { move, TYPE_LABELS } from '../../quiz/words'
import { formCss as css, Field, FormError } from '../../ui/forms'
import { Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'
import { questionsKey } from './QuestionsPage'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const quizzesKey = ['content', 'quizzes']
const STATE_LABELS: Record<QuizAdminView['state'], string> = {
  RASCUNHO: 'Rascunho',
  PUBLICADO: 'No ar',
  ARQUIVADO: 'Fora do ar',
}

/** Simulados: listas fixas de questões publicadas, sempre em modo prova. */
export function QuizzesPage() {
  const can = useAdmin()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const quizzes = useQuery({
    queryKey: quizzesKey,
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/quizzes')),
  })
  const create = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/quizzes', { body: { title } })),
    onSuccess: (quiz) => navigate({ to: '/admin/simulados/$quizId', params: { quizId: quiz.id } }),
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
        <h1>Simulados</h1>
        <p className={ad.lead}>
          Monte uma prova com questões publicadas, dê um tempo se quiser e publique. Quem estuda vê a correção
          ao finalizar.
        </p>
      </header>
      <AdminNav />
      <form className={ad.new} onSubmit={submit} aria-label="Novo simulado">
        <Field
          label="Título do simulado novo"
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
        <FormError message={message(create.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={!title.trim() || create.isPending}>
            Criar simulado
          </button>
        </div>
      </form>
      {quizzes.isPending && <Skeleton lines={4} label="Carregando simulados" />}
      {quizzes.isError && <FormError message="Não consegui carregar os simulados." />}
      {quizzes.data?.length === 0 && <p className={ad.empty}>Nenhum simulado ainda.</p>}
      <ul className={ad.cards}>
        {(quizzes.data ?? []).map((quiz) => (
          <li key={quiz.id} className={ad.cardRow}>
            <div>
              <p className={ad.cardTitle}>
                <Link to="/admin/simulados/$quizId" params={{ quizId: quiz.id }}>
                  {quiz.title}
                </Link>
              </p>
              <small className={ad.cardMeta}>
                {STATE_LABELS[quiz.state]} · {quiz.questions.length}{' '}
                {quiz.questions.length === 1 ? 'questão' : 'questões'}
                {quiz.timeLimitMin && ` · ${quiz.timeLimitMin} minutos`}
                {quiz.attempts > 0 &&
                  ` · ${quiz.attempts} ${quiz.attempts === 1 ? 'tentativa' : 'tentativas'}`}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function QuizEditPage() {
  const { quizId } = useParams({ from: '/admin/simulados/$quizId' })
  const can = useAdmin()
  const quiz = useQuery({
    queryKey: [...quizzesKey, quizId],
    enabled: can.content,
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/quizzes/{id}', { params: { path: { id: quizId } } })),
  })
  if (can.loading || (can.content && quiz.isPending))
    return <Skeleton lines={8} label="Carregando o simulado" />
  if (!can.content) return <Notice title="Administração">Sua conta não tem acesso a esta área.</Notice>
  if (quiz.isError || !quiz.data)
    return <Notice title="Simulado não encontrado">{message(quiz.error)}</Notice>
  return <Editor quiz={quiz.data} />
}

function Editor({ quiz }: { quiz: QuizAdminView }) {
  const client = useQueryClient()
  const [title, setTitle] = useState(quiz.title)
  const [description, setDescription] = useState(quiz.description ?? '')
  const [minutes, setMinutes] = useState<number | ''>(quiz.timeLimitMin ?? '')
  const [ids, setIds] = useState(quiz.questions.map((x) => x.id))
  const [filter, setFilter] = useState('')
  useEffect(() => {
    setTitle(quiz.title)
    setDescription(quiz.description ?? '')
    setMinutes(quiz.timeLimitMin ?? '')
    setIds(quiz.questions.map((x) => x.id))
  }, [quiz])
  const bank = useQuery({
    queryKey: questionsKey,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/questions')),
  })
  const live = (bank.data ?? []).filter((x) => !x.archived && x.publishedNumber)
  const byId = new Map((bank.data ?? []).map((x) => [x.id, x]))
  const dirty =
    title !== quiz.title ||
    description !== (quiz.description ?? '') ||
    minutes !== (quiz.timeLimitMin ?? '') ||
    JSON.stringify(ids) !== JSON.stringify(quiz.questions.map((x) => x.id))
  const done = async (data: QuizAdminView) => {
    client.setQueryData([...quizzesKey, quiz.id], data)
    await client.invalidateQueries({ queryKey: quizzesKey, exact: true })
    await client.invalidateQueries({ queryKey: ['quiz'] })
  }
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/quizzes/{id}', {
          params: { path: { id: quiz.id } },
          body: { title, description: description || null, timeLimitMin: minutes || null, questionIds: ids },
        }),
      ),
    onSuccess: done,
  })
  const publish = useMutation({
    mutationFn: async () => {
      if (dirty) await save.mutateAsync()
      return unwrap(
        await api.POST('/api/v1/admin/quizzes/{id}/publish', { params: { path: { id: quiz.id } } }),
      )
    },
    onSuccess: done,
  })
  const archive = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/admin/quizzes/{id}/archive', { params: { path: { id: quiz.id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: quizzesKey }),
  })
  const words = filter.toLowerCase()
  const options = live
    .filter((x) => !ids.includes(x.id) && (!words || x.stem.toLowerCase().includes(words)))
    .slice(0, 30)

  return (
    <div className={`${css.page} ${ad.page}`}>
      <header>
        <p>
          <Link to="/admin/simulados">Simulados</Link>
        </p>
        <h1>{quiz.title}</h1>
        <p className={ad.lead}>
          {STATE_LABELS[quiz.state]}
          {quiz.attempts > 0 &&
            ` · ${quiz.attempts} ${quiz.attempts === 1 ? 'tentativa' : 'tentativas'}; mudar agora não mexe nelas`}
        </p>
      </header>
      <form
        className={css.form}
        onSubmit={(e) => {
          e.preventDefault()
          save.mutate()
        }}
      >
        <Field label="Título" value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} />
        <div className={ad.fieldBlock}>
          <label htmlFor="descricao">
            <strong>Descrição</strong> (opcional)
          </label>
          <textarea
            id="descricao"
            value={description}
            maxLength={1000}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>
        <Field
          label="Tempo em minutos (vazio: sem tempo)"
          type="number"
          min={1}
          max={600}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value ? Number(e.target.value) : '')}
        />

        <section className={css.section} aria-labelledby="escolhidas">
          <h2 id="escolhidas">Questões do simulado ({ids.length})</h2>
          {ids.length === 0 && <p className={css.hint}>Escolha questões publicadas logo abaixo.</p>}
          <ol className={ad.picked}>
            {ids.map((id, i) => {
              const x = byId.get(id)
              return (
                <li key={id}>
                  <span>
                    {x?.stem ?? 'Questão'}
                    {x && <small> · {TYPE_LABELS[x.type]}</small>}
                    {x && (x.archived || !x.publishedNumber) && (
                      <small className={ad.warning}> · fora do ar</small>
                    )}
                  </span>
                  <button
                    type="button"
                    className={css.secondary}
                    aria-label={`Subir a questão ${i + 1}`}
                    disabled={i === 0}
                    onClick={() => setIds(move(ids, i, -1))}
                  >
                    <ArrowUp size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={css.secondary}
                    aria-label={`Descer a questão ${i + 1}`}
                    disabled={i === ids.length - 1}
                    onClick={() => setIds(move(ids, i, 1))}
                  >
                    <ArrowDown size={18} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className={css.secondary}
                    aria-label={`Tirar a questão ${i + 1}`}
                    onClick={() => setIds(ids.filter((y) => y !== id))}
                  >
                    <Trash2 size={18} aria-hidden="true" />
                  </button>
                </li>
              )
            })}
          </ol>
        </section>

        <section className={css.section} aria-labelledby="banco">
          <h2 id="banco">Questões publicadas</h2>
          <Field
            label="Buscar pelo enunciado"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          />
          {bank.isPending && <Skeleton lines={3} label="Carregando questões" />}
          {bank.data && options.length === 0 && (
            <p className={css.hint}>Nenhuma questão publicada fora do simulado.</p>
          )}
          <ul className={ad.picked}>
            {options.map((x) => (
              <li key={x.id}>
                <span>
                  {x.stem} <small>· {TYPE_LABELS[x.type]}</small>
                </span>
                <button type="button" className={css.secondary} onClick={() => setIds([...ids, x.id])}>
                  Pôr no simulado
                </button>
              </li>
            ))}
          </ul>
        </section>

        <FormError message={message(save.error) ?? message(publish.error) ?? message(archive.error)} />
        {publish.isSuccess && <p role="status">Simulado no ar.</p>}
        <div className={css.actions}>
          <button type="submit" className={css.secondary} disabled={save.isPending || !dirty}>
            {save.isPending ? 'Salvando…' : dirty ? 'Salvar' : 'Salvo'}
          </button>
          <button
            type="button"
            className={ui.button}
            onClick={() => publish.mutate()}
            disabled={publish.isPending}
          >
            {quiz.state === 'PUBLICADO' ? 'Salvar e manter no ar' : 'Publicar simulado'}
          </button>
          {quiz.state === 'PUBLICADO' && (
            <button
              type="button"
              className={css.danger}
              onClick={() => archive.mutate()}
              disabled={archive.isPending}
            >
              Tirar do ar
            </button>
          )}
        </div>
      </form>
    </div>
  )
}
