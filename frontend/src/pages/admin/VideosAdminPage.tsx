import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams } from '@tanstack/react-router'
import { Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useState } from 'react'
import { api, regionsQuery, sourcesQuery, unwrap, type VideoAdminView } from '../../api/client'
import { formCss as css, Field, FormError } from '../../ui/forms'
import { Notice, Skeleton } from '../../ui/parts'
import ui from '../../ui/parts.module.css'
import { clockOf, parseClock } from '../../video/vtt'
import { AdminNav, useAdmin } from './AdminNav'
import ad from './admin.module.css'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const videosKey = ['content', 'videos']
const STATES: Record<VideoAdminView['video']['state'], string> = {
  RASCUNHO: 'Rascunho',
  PUBLICADO: 'No ar',
  ARQUIVADO: 'Fora do ar',
}

export function VideosAdminPage() {
  const can = useAdmin()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const videos = useQuery({
    queryKey: videosKey,
    enabled: can.content,
    queryFn: async () => unwrap(await api.GET('/api/v1/admin/videos')),
  })
  const create = useMutation({
    mutationFn: async () => unwrap(await api.POST('/api/v1/admin/videos', { body: { title } })),
    onSuccess: (view) => navigate({ to: '/admin/videos/$videoId', params: { videoId: view.video.id } }),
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
        <h1>Vídeos</h1>
        <p className={ad.lead}>
          Vídeo vai ao ar com o arquivo (MP4 ou WebM, até 100 MB), a origem, a licença ou autorização e a
          legenda em português. Sem fala, marque que não tem.
        </p>
      </header>
      <AdminNav />
      <form className={ad.new} onSubmit={submit} aria-label="Novo vídeo">
        <Field
          label="Título do vídeo novo"
          value={title}
          maxLength={200}
          onChange={(e) => setTitle(e.target.value)}
        />
        <FormError message={message(create.error)} />
        <div className={css.actions}>
          <button type="submit" className={ui.button} disabled={!title.trim() || create.isPending}>
            Criar vídeo
          </button>
        </div>
      </form>
      {videos.isPending && <Skeleton lines={4} label="Carregando vídeos" />}
      {videos.data?.length === 0 && <p className={ad.empty}>Nenhum vídeo ainda.</p>}
      <ul className={ad.cards}>
        {(videos.data ?? []).map(({ video, problems }) => (
          <li key={video.id} className={ad.cardRow}>
            <div>
              <p className={ad.cardTitle}>
                <Link to="/admin/videos/$videoId" params={{ videoId: video.id }}>
                  {video.title}
                </Link>
              </p>
              <small className={ad.cardMeta}>
                {STATES[video.state]}
                {video.durationMs && ` · ${clockOf(video.durationMs)}`}
                {problems.length > 0 && video.state === 'RASCUNHO' && ' · falta completar'}
              </small>
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export function VideoEditPage() {
  const { videoId } = useParams({ from: '/admin/videos/$videoId' })
  const can = useAdmin()
  const view = useQuery({
    queryKey: [...videosKey, videoId],
    enabled: can.content,
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/admin/videos/{id}', { params: { path: { id: videoId } } })),
  })
  if (can.loading || (can.content && view.isPending)) return <Skeleton lines={8} label="Carregando o vídeo" />
  if (!can.content) return <Notice title="Administração">Sua conta não tem acesso a esta área.</Notice>
  if (view.isError || !view.data) return <Notice title="Vídeo não encontrado">{message(view.error)}</Notice>
  return <Editor view={view.data} />
}

interface ChapterRow {
  at: string
  title: string
}

function Editor({ view }: { view: VideoAdminView }) {
  const { video, problems } = view
  const client = useQueryClient()
  const regions = useQuery(regionsQuery)
  const sources = useQuery(sourcesQuery)
  const initial = () => ({
    title: video.title,
    description: video.description ?? '',
    objective: video.objective ?? '',
    taxonomyId: video.taxonomyId ?? '',
    origin: video.origin ?? '',
    license: video.license ?? '',
    sourceId: video.source?.sourceId ?? '',
    pageStart: video.source?.pageStart ?? 1,
    pageEnd: video.source?.pageEnd ?? 1,
    noSpeech: video.noSpeech,
    durationMs: video.durationMs ?? null,
    chapters: video.chapters.map((c) => ({ at: clockOf(c.startMs), title: c.title })) as ChapterRow[],
  })
  const [form, setForm] = useState(initial)
  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega o formulário quando o servidor devolve o vídeo
  useEffect(() => setForm(initial()), [view])
  const set = (change: Partial<ReturnType<typeof initial>>) => setForm((f) => ({ ...f, ...change }))
  const done = (data: VideoAdminView) => {
    client.setQueryData([...videosKey, video.id], data)
    void client.invalidateQueries({ queryKey: videosKey, exact: true })
    void client.invalidateQueries({ queryKey: ['videos'] })
  }
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/videos/{id}', {
          params: { path: { id: video.id } },
          body: {
            title: form.title,
            description: form.description || null,
            objective: form.objective || null,
            taxonomyId: form.taxonomyId || null,
            conceptId: video.conceptId ?? null,
            origin: form.origin || null,
            license: form.license || null,
            sourceId: form.sourceId || null,
            pageStart: form.sourceId ? form.pageStart : null,
            pageEnd: form.sourceId ? form.pageEnd : null,
            noSpeech: form.noSpeech,
            durationMs: form.durationMs,
            chapters: form.chapters
              .map((c) => ({ startMs: parseClock(c.at) ?? -1, title: c.title }))
              .filter((c) => c.startMs >= 0 && c.title.trim()),
          },
        }),
      ),
    onSuccess: done,
  })
  const publish = useMutation({
    mutationFn: async () => {
      await save.mutateAsync()
      return unwrap(
        await api.POST('/api/v1/admin/videos/{id}/publish', { params: { path: { id: video.id } } }),
      )
    },
    onSuccess: done,
  })
  const archive = useMutation({
    mutationFn: async () =>
      unwrap(await api.POST('/api/v1/admin/videos/{id}/archive', { params: { path: { id: video.id } } })),
    onSuccess: () => client.invalidateQueries({ queryKey: videosKey }),
  })
  const badChapter = form.chapters.some((c) => c.title.trim() && parseClock(c.at) === null)

  return (
    <div className={ad.workspace}>
      <header>
        <p>
          <Link to="/admin/videos">Vídeos</Link>
        </p>
        <h1>{video.title}</h1>
        <p className={ad.lead}>{STATES[video.state]}</p>
      </header>
      <div className={ad.editor}>
        <form
          className={css.form}
          onSubmit={(e) => {
            e.preventDefault()
            save.mutate()
          }}
        >
          <Field
            label="Título"
            value={form.title}
            maxLength={200}
            onChange={(e) => set({ title: e.target.value })}
          />
          <div className={ad.fieldBlock}>
            <label htmlFor="video-descricao">
              <strong>Descrição</strong>
            </label>
            <textarea
              id="video-descricao"
              value={form.description}
              maxLength={2000}
              onChange={(e) => set({ description: e.target.value })}
            />
          </div>
          <Field
            label="Objetivo educacional (opcional)"
            value={form.objective}
            maxLength={1000}
            onChange={(e) => set({ objective: e.target.value })}
          />
          <label className={css.field}>
            <span>Região ou assunto</span>
            <select value={form.taxonomyId} onChange={(e) => set({ taxonomyId: e.target.value })}>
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
          <Field
            label="Origem"
            hint="Quem gravou ou de onde veio o vídeo."
            value={form.origin}
            maxLength={500}
            onChange={(e) => set({ origin: e.target.value })}
          />
          <Field
            label="Licença ou autorização"
            hint="Ex.: gravado pelo dono do app; CC BY 4.0; autorização por escrito de quem gravou."
            value={form.license}
            maxLength={300}
            onChange={(e) => set({ license: e.target.value })}
          />
          <fieldset className={ad.fieldBlock}>
            <legend>
              <strong>Material relacionado</strong> (opcional)
            </legend>
            <div className={ad.ref}>
              <label>
                Fonte
                <select value={form.sourceId} onChange={(e) => set({ sourceId: e.target.value })}>
                  <option value="">Nenhuma</option>
                  {(sources.data ?? []).map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>
              {form.sourceId && (
                <>
                  <label>
                    Página
                    <input
                      type="number"
                      min={1}
                      value={form.pageStart}
                      onChange={(e) => set({ pageStart: Number(e.target.value) })}
                    />
                  </label>
                  <label>
                    até
                    <input
                      type="number"
                      min={form.pageStart}
                      value={form.pageEnd}
                      onChange={(e) => set({ pageEnd: Number(e.target.value) })}
                    />
                  </label>
                </>
              )}
            </div>
          </fieldset>
          <label className={ad.check}>
            <input
              type="checkbox"
              checked={form.noSpeech}
              onChange={(e) => set({ noSpeech: e.target.checked })}
            />
            O vídeo não tem fala (a legenda deixa de ser obrigatória)
          </label>
          <fieldset className={ad.fieldBlock}>
            <legend>
              <strong>Capítulos</strong> (tempo como 1:05)
            </legend>
            {form.chapters.map((c, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lista editada pela posição
              <div key={i} className={ad.ref}>
                <input
                  aria-label={`Tempo do capítulo ${i + 1}`}
                  value={c.at}
                  inputMode="numeric"
                  onChange={(e) =>
                    set({
                      chapters: form.chapters.map((x, j) => (j === i ? { ...x, at: e.target.value } : x)),
                    })
                  }
                />
                <input
                  className={ad.grow}
                  aria-label={`Título do capítulo ${i + 1}`}
                  value={c.title}
                  maxLength={120}
                  onChange={(e) =>
                    set({
                      chapters: form.chapters.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)),
                    })
                  }
                />
                <button
                  type="button"
                  className={css.secondary}
                  aria-label={`Tirar o capítulo ${i + 1}`}
                  onClick={() => set({ chapters: form.chapters.filter((_, j) => j !== i) })}
                >
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </div>
            ))}
            {badChapter && (
              <p className={css.error}>Tempo de capítulo inválido: use minutos:segundos, como 1:05.</p>
            )}
            <button
              type="button"
              className={css.secondary}
              onClick={() => set({ chapters: [...form.chapters, { at: '0:00', title: '' }] })}
            >
              <Plus size={18} aria-hidden="true" /> Capítulo
            </button>
          </fieldset>
          {problems.length > 0 && (
            <div className={ad.warning} role="status">
              <p>Falta para publicar:</p>
              <ul>
                {problems.map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            </div>
          )}
          <FormError message={message(save.error) ?? message(publish.error) ?? message(archive.error)} />
          {publish.isSuccess && <p role="status">Vídeo no ar.</p>}
          <div className={css.actions}>
            <button type="submit" className={css.secondary} disabled={save.isPending || badChapter}>
              {save.isPending ? 'Salvando…' : 'Salvar'}
            </button>
            {video.state !== 'PUBLICADO' && (
              <button
                type="button"
                className={ui.button}
                onClick={() => publish.mutate()}
                disabled={publish.isPending || badChapter}
              >
                Conferi, publicar
              </button>
            )}
            {video.state === 'PUBLICADO' && (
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
        <aside className={ad.media}>
          <Upload view={view} onDone={done} />
          {video.storageId && (
            <section aria-labelledby="previa">
              <h2 id="previa">Prévia</h2>
              {/* biome-ignore lint/a11y/useMediaCaption: prévia do dono; a legenda entra quando enviada */}
              <video
                key={`${video.storageId}`}
                className={ad.preview}
                src={`/api/v1/videos/${video.id}/file`}
                controls
                preload="metadata"
                onLoadedMetadata={(e) => {
                  const ms = Math.round(e.currentTarget.duration * 1000)
                  if (Number.isFinite(ms) && ms > 0 && ms !== form.durationMs) set({ durationMs: ms })
                }}
              />
              {form.durationMs && (
                <p className={css.hint}>Duração lida do arquivo: {clockOf(form.durationMs)}.</p>
              )}
            </section>
          )}
          <Tracks view={view} onDone={done} />
        </aside>
      </div>
    </div>
  )
}

function Upload({ view, onDone }: { view: VideoAdminView; onDone: (v: VideoAdminView) => void }) {
  const [file, setFile] = useState<File>()
  const upload = useMutation({
    mutationFn: async () => {
      const body = new FormData()
      if (file) body.append('file', file)
      return unwrap(
        await api.POST('/api/v1/admin/videos/{id}/file', {
          params: { path: { id: view.video.id } },
          // biome-ignore lint/suspicious/noExplicitAny: o contrato descreve multipart como objeto; o envio real é FormData
          body: body as any,
        }),
      )
    },
    onSuccess: (data) => {
      setFile(undefined)
      onDone(data)
    },
  })
  return (
    <section aria-labelledby="arquivo">
      <h2 id="arquivo">Arquivo</h2>
      <label className={css.field}>
        <span>{view.video.storageId ? 'Trocar o arquivo do vídeo' : 'Enviar o arquivo do vídeo'}</span>
        <input type="file" accept="video/mp4,video/webm" onChange={(e) => setFile(e.target.files?.[0])} />
      </label>
      <FormError message={message(upload.error)} />
      <button
        type="button"
        className={css.secondary}
        disabled={!file || upload.isPending}
        onClick={() => upload.mutate()}
      >
        {upload.isPending ? 'Enviando…' : 'Enviar'}
      </button>
    </section>
  )
}

function Tracks({ view, onDone }: { view: VideoAdminView; onDone: (v: VideoAdminView) => void }) {
  const [lang, setLang] = useState('pt-BR')
  const [label, setLabel] = useState('Português')
  const [vtt, setVtt] = useState('')
  const save = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/admin/videos/{id}/tracks/{lang}', {
          params: { path: { id: view.video.id, lang } },
          body: { label, vtt },
        }),
      ),
    onSuccess: (data) => {
      setVtt('')
      onDone(data)
    },
  })
  const remove = useMutation({
    mutationFn: async (code: string) =>
      unwrap(
        await api.DELETE('/api/v1/admin/videos/{id}/tracks/{lang}', {
          params: { path: { id: view.video.id, lang: code } },
        }),
      ),
    onSuccess: onDone,
  })
  return (
    <section aria-labelledby="legendas">
      <h2 id="legendas">Legendas</h2>
      {view.video.tracks.length === 0 && <p className={css.hint}>Nenhuma legenda ainda.</p>}
      <ul className={ad.picked}>
        {view.video.tracks.map((t) => (
          <li key={t.lang}>
            <span>
              {t.label} <small>({t.lang})</small>
            </span>
            <button
              type="button"
              className={css.secondary}
              aria-label={`Tirar a legenda ${t.label}`}
              onClick={() => remove.mutate(t.lang)}
            >
              <Trash2 size={18} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
      <Field label="Idioma" value={lang} onChange={(e) => setLang(e.target.value)} />
      <Field label="Nome no player" value={label} onChange={(e) => setLabel(e.target.value)} />
      <label className={css.field}>
        <span>Arquivo de legenda (.vtt)</span>
        <input
          type="file"
          accept=".vtt,text/vtt"
          onChange={async (e) => {
            const chosen = e.target.files?.[0]
            if (chosen) setVtt(await chosen.text())
          }}
        />
      </label>
      <div className={ad.fieldBlock}>
        <label htmlFor="vtt">
          <strong>Ou cole o WebVTT</strong>
        </label>
        <textarea
          id="vtt"
          value={vtt}
          rows={5}
          onChange={(e) => setVtt(e.target.value)}
          placeholder="WEBVTT"
        />
      </div>
      <FormError message={message(save.error) ?? message(remove.error)} />
      <button
        type="button"
        className={css.secondary}
        disabled={!vtt.trim() || save.isPending}
        onClick={() => save.mutate()}
      >
        Salvar legenda
      </button>
    </section>
  )
}
