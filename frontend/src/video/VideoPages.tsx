import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { Box, Captions, Star, Trash2 } from 'lucide-react'
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react'
import {
  ApiError,
  api,
  regionsQuery,
  unwrap,
  type VideoNote,
  type VideoView,
  videoQuery,
  videosQuery,
} from '../api/client'
import { normalize } from '../lab/anatomy'
import { Choice, NeedsAccount } from '../study/StudyPage'
import { FormError, formCss } from '../ui/forms'
import { Notice, Place, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import css from './Video.module.css'
import { type Cue, clockOf, parseVtt } from './vtt'

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)
const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export function VideosPage() {
  return (
    <NeedsAccount>
      <VideoList />
    </NeedsAccount>
  )
}

function VideoList() {
  const videos = useQuery(videosQuery)
  const regions = useQuery(regionsQuery)
  const [only, setOnly] = useState<'todos' | 'favoritos' | 'andamento'>('todos')
  const regionName = (id?: string | null) => regions.data?.find((r) => r.id === id)?.name
  const shown = (videos.data ?? []).filter((v) =>
    only === 'favoritos' ? v.favorite : only === 'andamento' ? v.positionMs > 0 && !v.completed : true,
  )
  return (
    <div className={css.page}>
      <header>
        <h1>Vídeos</h1>
        <p className={css.lead}>
          Demonstrações curtas com legenda e transcrição. Cada vídeo diz de onde veio e com que autorização.
        </p>
      </header>
      {videos.isPending && <Skeleton lines={6} label="Carregando os vídeos" />}
      {videos.isError && (
        <Notice title="Não consegui carregar os vídeos" retry={() => void videos.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {videos.data?.length === 0 && (
        <p className={css.empty}>
          Ainda não há vídeos publicados. Eles aparecem aqui quando o dono do app publicar.
        </p>
      )}
      {(videos.data?.length ?? 0) > 0 && (
        <fieldset className={css.choices}>
          <legend>Mostrar</legend>
          <Choice pressed={only === 'todos'} onClick={() => setOnly('todos')}>
            Todos
          </Choice>
          <Choice pressed={only === 'andamento'} onClick={() => setOnly('andamento')}>
            Em andamento
          </Choice>
          <Choice pressed={only === 'favoritos'} onClick={() => setOnly('favoritos')}>
            Favoritos
          </Choice>
        </fieldset>
      )}
      <ul className={css.grid}>
        {shown.map((v) => (
          <li key={v.id}>
            <h2>
              <Link to="/videos/$videoId" params={{ videoId: v.id }}>
                {v.title}
              </Link>
            </h2>
            <p className={css.meta}>
              {v.favorite && (
                <>
                  <Star size={14} aria-label="favorito" />{' '}
                </>
              )}
              {[v.durationMs && clockOf(v.durationMs), regionName(v.regionId), v.noSpeech && 'sem fala']
                .filter(Boolean)
                .join(' · ')}
            </p>
            {v.description && <p>{v.description}</p>}
            {v.completed ? (
              <p className={css.meta}>Assistido até o fim.</p>
            ) : (
              v.positionMs > 0 && <p className={css.meta}>Parou em {clockOf(v.positionMs)}.</p>
            )}
          </li>
        ))}
      </ul>
      {(videos.data?.length ?? 0) > 0 && shown.length === 0 && (
        <p className={css.empty}>Nenhum vídeo aqui.</p>
      )}
    </div>
  )
}

export function VideoPage() {
  return (
    <NeedsAccount>
      <Player />
    </NeedsAccount>
  )
}

function Player() {
  const { videoId } = useParams({ from: '/videos/$videoId' })
  const video = useQuery(videoQuery(videoId))
  if (video.isPending) return <Skeleton lines={8} label="Carregando o vídeo" />
  if (video.isError) {
    const missing = video.error instanceof ApiError && video.error.status === 404
    return (
      <Notice title={missing ? 'Vídeo não encontrado' : 'Não consegui carregar o vídeo'}>
        <Link to="/videos">Voltar aos vídeos</Link>
      </Notice>
    )
  }
  return <Watch video={video.data} />
}

function Watch({ video }: { video: VideoView }) {
  const client = useQueryClient()
  const element = useRef<HTMLVideoElement>(null)
  const [time, setTime] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [failed, setFailed] = useState(false)
  const [resumed, setResumed] = useState<number | null>(null)
  const [source, setSource] = useState(`/api/v1/videos/${video.id}/file`)
  const lastSaved = useRef(0)
  const regions = useQuery(regionsQuery)
  const region = regions.data?.find((r) => r.id === video.regionId)?.name

  const save = (completed?: boolean) => {
    const at = Math.floor((element.current?.currentTime ?? 0) * 1000)
    lastSaved.current = Date.now()
    void api.PUT('/api/v1/videos/{id}/progress', {
      params: { path: { id: video.id } },
      body: { positionMs: at, completed: completed ?? null },
    })
  }
  // Ao sair da página, guarda onde parou.
  // biome-ignore lint/correctness/useExhaustiveDependencies: guarda só ao desmontar, com a posição do momento
  useEffect(() => () => save(), [])

  const favorite = useMutation({
    mutationFn: async (next: boolean) =>
      unwrap(
        await api.PUT('/api/v1/videos/{id}/favorite', {
          params: { path: { id: video.id } },
          body: { favorite: next },
        }),
      ),
    onSuccess: () => client.invalidateQueries({ queryKey: ['videos'] }),
  })

  const seek = (ms: number) => {
    const v = element.current
    if (!v) return
    v.currentTime = ms / 1000
    void v.play().catch(() => {})
  }

  const silent = () => {
    const v = element.current
    if (!v) return
    v.muted = true
    const track = v.textTracks[0]
    if (track) track.mode = 'showing'
  }

  return (
    <div className={css.page}>
      <header>
        <p>
          <Link to="/videos">Vídeos</Link>
        </p>
        <h1>{video.title}</h1>
        {!video.published && <p className={css.warning}>Rascunho: só você vê, para conferir.</p>}
      </header>
      <div className={css.layout}>
        <div className={css.main}>
          <div className={css.frame}>
            {/* biome-ignore lint/a11y/useMediaCaption: a legenda entra como <track> quando existe; vídeo sem fala é marcado assim pelo dono */}
            <video
              key={source}
              ref={element}
              className={css.video}
              src={source}
              controls
              preload="metadata"
              playsInline
              onLoadedMetadata={(e) => {
                const v = e.currentTarget
                v.playbackRate = speed
                if (video.positionMs > 0 && !video.completed && resumed === null) {
                  v.currentTime = video.positionMs / 1000
                  setResumed(video.positionMs)
                }
              }}
              onTimeUpdate={(e) => {
                setTime(e.currentTarget.currentTime * 1000)
                if (Date.now() - lastSaved.current > 10_000) save()
              }}
              onPause={() => save()}
              onEnded={() => save(true)}
              onError={() => setFailed(true)}
            >
              {video.tracks.map((t, i) => (
                <track
                  key={t.lang}
                  kind="captions"
                  src={`/api/v1/videos/${video.id}/tracks/${t.lang}`}
                  srcLang={t.lang}
                  label={t.label}
                  default={i === 0}
                />
              ))}
            </video>
          </div>
          {failed && (
            <Notice
              title="Não consegui carregar o vídeo"
              retry={async () => {
                // A sessão pode ter vencido no meio: renova pela API e volta ao ponto em que estava.
                await client.refetchQueries({ queryKey: ['videos', video.id] })
                setFailed(false)
                setSource(`/api/v1/videos/${video.id}/file?t=${Date.now()}`)
              }}
            >
              A conexão pode ter caído. O ponto em que você parou está guardado.
            </Notice>
          )}
          {resumed !== null && resumed > 0 && (
            <p className={css.meta} role="status">
              Continuando de {clockOf(resumed)}.{' '}
              <button type="button" className={css.inline} onClick={() => seek(0)}>
                Voltar ao começo
              </button>
            </p>
          )}
          <div className={css.controls}>
            <label className={css.speed}>
              Velocidade{' '}
              <select
                value={speed}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  setSpeed(next)
                  if (element.current) element.current.playbackRate = next
                }}
              >
                {SPEEDS.map((s) => (
                  <option key={s} value={s}>
                    {String(s).replace('.', ',')}×
                  </option>
                ))}
              </select>
            </label>
            {video.tracks.length > 0 && (
              <button type="button" className={formCss.secondary} onClick={silent}>
                <Captions size={18} aria-hidden="true" /> Sem som, com legenda
              </button>
            )}
            <button
              type="button"
              className={formCss.secondary}
              aria-pressed={video.favorite}
              onClick={() => favorite.mutate(!video.favorite)}
              disabled={favorite.isPending}
            >
              <Star size={18} aria-hidden="true" /> {video.favorite ? 'Favorito' : 'Marcar como favorito'}
            </button>
          </div>
          <About video={video} region={region} />
        </div>
        <aside className={css.aside}>
          {video.chapters.length > 0 && (
            <section className={css.panel} aria-labelledby="capitulos">
              <h2 id="capitulos">Capítulos</h2>
              <ol className={css.times}>
                {video.chapters.map((c, i) => {
                  const next = video.chapters[i + 1]?.startMs ?? Number.POSITIVE_INFINITY
                  return (
                    <li key={c.startMs}>
                      <button
                        type="button"
                        className={css.time}
                        aria-current={time >= c.startMs && time < next ? 'true' : undefined}
                        onClick={() => seek(c.startMs)}
                      >
                        <strong>{clockOf(c.startMs)}</strong> {c.title}
                      </button>
                    </li>
                  )
                })}
              </ol>
            </section>
          )}
          {video.tracks[0] && (
            <Transcript video={video} lang={video.tracks[0].lang} time={time} onSeek={seek} />
          )}
          <Notes video={video} time={time} onSeek={seek} />
        </aside>
      </div>
    </div>
  )
}

function About({ video, region }: { video: VideoView; region?: string }) {
  const facts = [
    ['Objetivo', video.objective],
    ['Região', region],
    ['Origem', video.origin],
    ['Licença ou autorização', video.license],
  ].filter(([, v]) => v)
  return (
    <section className={css.panel} aria-labelledby="sobre">
      <h2 id="sobre">Sobre o vídeo</h2>
      {video.description && <p>{video.description}</p>}
      <dl className={css.facts}>
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {video.source && (
        <p>
          Material relacionado:{' '}
          <Link to="/acervo" hash={video.source.sourceId}>
            {video.source.title},{' '}
            <Place
              sourceId={video.source.sourceId}
              page={video.source.pageStart}
              end={video.source.pageEnd}
            />
          </Link>
        </p>
      )}
      {video.conceptId && (
        <Link to="/laboratorio" search={{ estrutura: video.conceptId }} className={css.labLink}>
          <Box size={18} aria-hidden="true" /> Ver no laboratório 3D
        </Link>
      )}
    </section>
  )
}

/** Transcrição a partir da legenda: dá para buscar e pular para a fala. */
function Transcript({
  video,
  lang,
  time,
  onSeek,
}: {
  video: VideoView
  lang: string
  time: number
  onSeek: (ms: number) => void
}) {
  const [query, setQuery] = useState('')
  const vtt = useQuery({
    queryKey: ['videos', video.id, 'track', lang],
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET('/api/v1/videos/{id}/tracks/{lang}', {
          params: { path: { id: video.id, lang } },
          parseAs: 'text',
          signal,
        }),
      ) as unknown as string,
  })
  const cues: Cue[] = useMemo(() => (vtt.data ? parseVtt(vtt.data) : []), [vtt.data])
  const wanted = normalize(query)
  const shown = wanted ? cues.filter((c) => normalize(c.text).includes(wanted)) : cues
  return (
    <section className={css.panel} aria-labelledby="transcricao">
      <h2 id="transcricao">Transcrição</h2>
      <label className={formCss.field}>
        <span>Buscar na transcrição</span>
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
      </label>
      {vtt.isError && <FormError message="Não consegui carregar a transcrição." />}
      {wanted && (
        <p className={formCss.hint} aria-live="polite">
          {shown.length} {shown.length === 1 ? 'trecho' : 'trechos'}.
        </p>
      )}
      <ol className={css.times}>
        {shown.map((c) => (
          <li key={c.start}>
            <button
              type="button"
              className={css.time}
              aria-current={!wanted && time >= c.start && time < c.end ? 'true' : undefined}
              onClick={() => onSeek(c.start)}
            >
              <strong>{clockOf(c.start)}</strong> {c.text}
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}

function Notes({ video, time, onSeek }: { video: VideoView; time: number; onSeek: (ms: number) => void }) {
  const client = useQueryClient()
  const [text, setText] = useState('')
  const [at, setAt] = useState<number | null>(null)
  const refresh = () => client.invalidateQueries({ queryKey: ['videos', video.id] })
  const add = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.PUT('/api/v1/videos/{id}/notes/{noteId}', {
          params: { path: { id: video.id, noteId: crypto.randomUUID() } },
          body: { atMs: Math.floor(at ?? time), text },
        }),
      ),
    onSuccess: async () => {
      setText('')
      setAt(null)
      await refresh()
    },
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (text.trim()) add.mutate()
  }
  return (
    <section className={css.panel} aria-labelledby="notas">
      <h2 id="notas">Suas notas ({video.notes.length})</h2>
      <form onSubmit={submit} className={css.noteForm}>
        <label className={formCss.field}>
          <span>Nota em {clockOf(at ?? time)}</span>
          <textarea
            value={text}
            maxLength={2000}
            rows={2}
            onFocus={() => at === null && setAt(time)}
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        <FormError message={message(add.error)} />
        <button type="submit" className={ui.button} disabled={!text.trim() || add.isPending}>
          Anotar
        </button>
      </form>
      <ol className={css.times}>
        {video.notes.map((note) => (
          <NoteRow key={note.id} video={video} note={note} onSeek={onSeek} onChanged={refresh} />
        ))}
      </ol>
    </section>
  )
}

function NoteRow(props: {
  video: VideoView
  note: VideoNote
  onSeek: (ms: number) => void
  onChanged: () => void
}) {
  const { video, note, onSeek, onChanged } = props
  const remove = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.DELETE('/api/v1/videos/{id}/notes/{noteId}', {
          params: { path: { id: video.id, noteId: note.id } },
        }),
      ),
    onSuccess: onChanged,
  })
  return (
    <li className={css.note}>
      <button type="button" className={css.time} onClick={() => onSeek(note.atMs)}>
        <strong>{clockOf(note.atMs)}</strong> {note.text}
      </button>
      <button
        type="button"
        className={formCss.secondary}
        aria-label={`Apagar a nota de ${clockOf(note.atMs)}`}
        onClick={() => remove.mutate()}
        disabled={remove.isPending}
      >
        <Trash2 size={18} aria-hidden="true" />
      </button>
    </li>
  )
}
