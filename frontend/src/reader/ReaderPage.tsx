import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, ChevronLeft, ChevronRight, Highlighter, Minus, Plus, Search, Trash2 } from 'lucide-react'
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy, TextLayer } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { type FormEvent, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ApiError, api, type Mark, type MarkColor, marksQuery, type ShelfSearch, unwrap } from '../api/client'
import { Link, useNavigate, useParams, useSearch } from '../nav'
import { NeedsAccount } from '../study/StudyPage'
import { FormError, formCss } from '../ui/forms'
import { Notice, PageTitle, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import { capture, locate } from './anchor'
import css from './Reader.module.css'
import { COLOR_LABELS, COLORS } from './words'

GlobalWorkerOptions.workerSrc = workerUrl

const message = (error: unknown) => (error instanceof Error ? error.message : undefined)

export function ReaderPage() {
  return (
    <NeedsAccount>
      <Reader />
    </NeedsAccount>
  )
}

type Loaded =
  { state: 'loading' } | { state: 'error'; error: string } | { state: 'ready'; doc: PDFDocumentProxy }

/** Baixa o PDF pela API (com a sessão) e abre no pdf.js. Nada de link público: o arquivo vem como dados. */
function usePdf(sourceId: string, sha?: string): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' })
  useEffect(() => {
    if (!sha) return
    let task: ReturnType<typeof getDocument> | undefined
    let cancelled = false
    setLoaded({ state: 'loading' })
    ;(async () => {
      try {
        const result = await api.GET('/api/v1/library/{sourceId}/file', {
          params: { path: { sourceId } },
          parseAs: 'arrayBuffer',
        })
        const data = unwrap(result) as unknown as ArrayBuffer
        if (cancelled) return
        task = getDocument({ data: new Uint8Array(data) })
        const doc = await task.promise
        if (!cancelled) setLoaded({ state: 'ready', doc })
      } catch (error) {
        if (!cancelled) setLoaded({ state: 'error', error: message(error) ?? 'Não consegui abrir o PDF.' })
      }
    })()
    return () => {
      cancelled = true
      void task?.destroy()
    }
  }, [sourceId, sha])
  return loaded
}

interface Selected {
  page: number
  quote: string
  prefix: string
  suffix: string
  startOffset: number
  endOffset: number
}

function Reader() {
  const { sourceId } = useParams('/acervo/ler/:sourceId')
  const search = useSearch('/acervo/ler/:sourceId')
  const navigate = useNavigate()
  const client = useQueryClient()
  const item = useQuery({
    queryKey: ['library', 'item', sourceId],
    queryFn: async () =>
      unwrap(await api.GET('/api/v1/library/{sourceId}', { params: { path: { sourceId } } })),
  })
  const marks = useQuery(marksQuery(sourceId))
  const pdf = usePdf(sourceId, item.data?.fileSha256)
  const total = pdf.state === 'ready' ? pdf.doc.numPages : (item.data?.pageCount ?? 1)
  const page = Math.min(Math.max(search.pagina ?? 1, 1), total)
  const [zoom, setZoom] = useState(1)
  const [selected, setSelected] = useState<Selected | null>(null)
  const clearing = useRef(0)
  // No celular, tocar na cor pode desfazer a seleção antes de o toque chegar ao botão: o trecho espera um instante.
  const onSelect = useCallback((next: Selected | null) => {
    clearTimeout(clearing.current)
    if (next) setSelected(next)
    else clearing.current = window.setTimeout(() => setSelected(null), 500)
  }, [])
  useEffect(() => () => clearTimeout(clearing.current), [])
  const [said, setSaid] = useState('')
  const go = useCallback(
    (to: number) => {
      setSelected(null)
      void navigate({
        to: '/acervo/ler/:sourceId',
        params: { sourceId },
        search: { pagina: to },
        replace: true,
      })
    },
    [navigate, sourceId],
  )
  const refresh = () => client.invalidateQueries({ queryKey: ['library'] })
  const save = useMutation({
    mutationFn: async (body: {
      id: string
      page: number
      kind: Mark['kind']
      color?: MarkColor
      note?: string | null
      quote?: string
      prefix?: string
      suffix?: string
      startOffset?: number
      endOffset?: number
    }) =>
      unwrap(
        await api.PUT('/api/v1/library/{sourceId}/marks/{id}', {
          params: { path: { sourceId, id: body.id } },
          body,
        }),
      ),
    onSuccess: async (mark) => {
      setSaid(mark.kind === 'DESTAQUE' ? 'Trecho destacado.' : 'Página marcada.')
      await refresh()
    },
  })
  const highlight = (color: MarkColor) => {
    if (!selected) return
    save.mutate({ id: crypto.randomUUID(), kind: 'DESTAQUE', color, ...selected })
    window.getSelection()?.removeAllRanges()
    setSelected(null)
  }

  if (item.isPending) return <Skeleton lines={8} label="Abrindo o PDF" />
  if (item.isError) {
    const missing = item.error instanceof ApiError && item.error.status === 404
    return (
      <Notice title={missing ? 'Este PDF não está disponível para leitura' : 'Não consegui abrir o PDF'}>
        {missing ? 'A leitura no app depende de autorização de quem tem o direito sobre o material. ' : ''}
        <Link to="/acervo">Voltar ao acervo</Link>
      </Notice>
    )
  }
  const doc = item.data
  const pageMarks = (marks.data ?? []).filter((m) => m.page === page)
  const bookmarked = pageMarks.find((m) => m.kind === 'MARCADOR')

  return (
    <div className={css.reader}>
      <header className={css.header}>
        <p>
          <Link to="/acervo">Acervo</Link>
        </p>
        <PageTitle>{doc.title}</PageTitle>
        <p className={css.meta}>
          {doc.authors && `${doc.authors} · `}
          {doc.license ?? (doc.rights === 'RESERVADO' ? 'Direitos reservados' : 'Direitos não informados')}
          {doc.readingBasis && ` · Leitura liberada: ${doc.readingBasis}`}
          {!doc.open && ' · Fechado para quem estuda (você vê porque cuida do conteúdo)'}
        </p>
        {doc.pagesWithoutText > 0 && (
          <p className={css.warning}>
            {doc.pagesWithoutText === doc.pageCount
              ? 'Este PDF não tem texto, só imagem: não dá para buscar nem destacar trechos. Marcadores de página funcionam.'
              : `${doc.pagesWithoutText} de ${doc.pageCount} páginas são só imagem: ficam fora da busca e não aceitam destaque.`}
          </p>
        )}
      </header>

      <div className={css.toolbar} role="toolbar" aria-label="Leitura">
        <button
          type="button"
          className={formCss.secondary}
          onClick={() => go(page - 1)}
          disabled={page <= 1}
          aria-label="Página anterior"
        >
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <PageInput page={page} total={total} onGo={go} />
        <button
          type="button"
          className={formCss.secondary}
          onClick={() => go(page + 1)}
          disabled={page >= total}
          aria-label="Próxima página"
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
        <span className={css.gap} />
        <span className={css.zoom}>
          <button
            type="button"
            className={formCss.secondary}
            onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.25) * 100) / 100))}
            aria-label="Diminuir"
          >
            <Minus size={18} aria-hidden="true" />
          </button>
          <button
            type="button"
            className={formCss.secondary}
            onClick={() => setZoom(1)}
            aria-pressed={zoom === 1}
          >
            Ajustar à largura
          </button>
          <button
            type="button"
            className={formCss.secondary}
            onClick={() => setZoom((z) => Math.min(3, Math.round((z + 0.25) * 100) / 100))}
            aria-label="Aumentar"
          >
            <Plus size={18} aria-hidden="true" />
          </button>
        </span>
        <button
          type="button"
          className={formCss.secondary}
          aria-pressed={Boolean(bookmarked)}
          disabled={save.isPending}
          onClick={() => {
            if (bookmarked) void removeMark(sourceId, bookmarked.id).then(refresh)
            else save.mutate({ id: crypto.randomUUID(), kind: 'MARCADOR', page })
          }}
        >
          <Bookmark size={18} aria-hidden="true" /> {bookmarked ? 'Página marcada' : 'Marcar página'}
        </button>
      </div>

      <fieldset className={css.highlightBar} data-ready={Boolean(selected)}>
        <legend className="sr-only">Destacar o trecho selecionado</legend>
        <Highlighter size={18} aria-hidden="true" />
        <span>
          {selected ? `Destacar “${short(selected.quote)}”:` : 'Selecione um trecho do texto para destacar.'}
        </span>
        {COLORS.map((color) => (
          <button
            key={color}
            type="button"
            className={css.swatch}
            data-color={color}
            disabled={!selected || save.isPending}
            // Clicar não pode desfazer a seleção antes de ela ser lida.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => highlight(color)}
          >
            {COLOR_LABELS[color]}
          </button>
        ))}
      </fieldset>
      <FormError message={message(save.error)} />
      <p className="sr-only" aria-live="polite">
        {said}
      </p>

      <div className={css.layout}>
        <div className={css.stage}>
          {pdf.state === 'loading' && <Skeleton lines={10} label="Abrindo o PDF" />}
          {pdf.state === 'error' && <Notice title="Não consegui abrir o PDF">{pdf.error}</Notice>}
          {pdf.state === 'ready' && (
            <PageView doc={pdf.doc} number={page} zoom={zoom} marks={pageMarks} onSelect={onSelect} />
          )}
        </div>
        <aside className={css.aside}>
          <SearchPanel sourceId={sourceId} onGo={go} />
          <MarksPanel
            sourceId={sourceId}
            marks={marks.data ?? []}
            current={page}
            onGo={go}
            onChanged={refresh}
          />
          {pdf.state === 'ready' && <Outline doc={pdf.doc} onGo={go} />}
        </aside>
      </div>
    </div>
  )
}

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 57)}…` : text)

async function removeMark(sourceId: string, id: string) {
  unwrap(await api.DELETE('/api/v1/library/{sourceId}/marks/{id}', { params: { path: { sourceId, id } } }))
}

function PageInput({ page, total, onGo }: { page: number; total: number; onGo: (page: number) => void }) {
  const [value, setValue] = useState(String(page))
  useEffect(() => setValue(String(page)), [page])
  const submit = (e: FormEvent) => {
    e.preventDefault()
    const n = Number(value)
    if (Number.isInteger(n) && n >= 1 && n <= total) onGo(n)
    else setValue(String(page))
  }
  return (
    <form onSubmit={submit} className={css.pageInput}>
      <label>
        Página{' '}
        <input
          type="number"
          min={1}
          max={total}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onBlur={submit}
        />
      </label>{' '}
      de {total}
    </form>
  )
}

interface Box {
  left: number
  top: number
  width: number
  height: number
}

/** Caracteres antes de um ponto do texto, contados como o `textContent` da camada de texto. */
function offsetIn(root: Node, node: Node, offset: number): number {
  const range = document.createRange()
  range.setStart(root, 0)
  range.setEnd(node, offset)
  return range.toString().length
}

function rangeFor(root: Node, start: number, end: number): Range | null {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  const range = document.createRange()
  let total = 0
  let begun = false
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = (node as Text).data.length
    if (!begun && start <= total + length) {
      range.setStart(node, start - total)
      begun = true
    }
    if (begun && end <= total + length) {
      range.setEnd(node, end - total)
      return range
    }
    total += length
  }
  return null
}

/**
 * No PDF, cada pedaço de texto fica solto na página. Arrastar a seleção pelo branco do fim da linha fazia o navegador
 * pular para o fim da página. Esta folha invisível fica atrás do texto e, na ordem do documento, logo depois do ponto
 * em que a seleção está: no branco, o cursor para ali. É a saída do visualizador do próprio pdf.js.
 */
function holdSelection(root: HTMLElement, sheet: HTMLElement) {
  const { focusNode, focusOffset, anchorNode, anchorOffset, isCollapsed } = window.getSelection() ?? {}
  const piece = focusNode instanceof Text ? focusNode.parentElement : null
  if (isCollapsed || !focusNode || !anchorNode || !piece || !root.contains(piece)) {
    // Sem seleção, a folha sai da frente: volta para o fim, sem altura.
    if (isCollapsed) root.append(sheet)
    sheet.hidden = Boolean(isCollapsed)
    return
  }
  const order = anchorNode.compareDocumentPosition(focusNode)
  const back =
    order === 0 ? (focusOffset ?? 0) < (anchorOffset ?? 0) : Boolean(order & Node.DOCUMENT_POSITION_PRECEDING)
  sheet.hidden = false
  if (back || focusOffset === 0) piece.before(sheet)
  else piece.after(sheet)
}

/**
 * Uma página: desenho no canvas, camada de texto por cima (para selecionar e buscar) e os destaques,
 * recalculados do texto a cada desenho. Por isso voltam no mesmo trecho em qualquer largura ou zoom.
 */
function PageView(props: {
  doc: PDFDocumentProxy
  number: number
  zoom: number
  marks: Mark[]
  onSelect: (selected: Selected | null) => void
}) {
  const { doc, number, zoom, marks, onSelect } = props
  const frame = useRef<HTMLDivElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const text = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [drawn, setDrawn] = useState(0)
  const [noText, setNoText] = useState(false)
  const [boxes, setBoxes] = useState<{ mark: Mark; boxes: Box[] }[]>([])
  const [lost, setLost] = useState(0)

  useEffect(() => {
    const element = frame.current
    if (!element) return
    const observer = new ResizeObserver(([entry]) => {
      const next = Math.floor(entry?.contentRect.width ?? 0)
      setWidth((old) => (Math.abs(old - next) > 2 ? next : old))
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!width || !canvas.current || !text.current || !wrap.current) return
    let cancelled = false
    let render: { cancel: () => void } | undefined
    let layer: TextLayer | undefined
    const target = canvas.current
    const layerDiv = text.current
    const box = wrap.current
    ;(async () => {
      const page = await doc.getPage(number)
      const scale = (width * zoom) / page.getViewport({ scale: 1 }).width
      const viewport = page.getViewport({ scale })
      const ratio = window.devicePixelRatio || 1
      target.width = Math.floor(viewport.width * ratio)
      target.height = Math.floor(viewport.height * ratio)
      target.style.width = `${viewport.width}px`
      target.style.height = `${viewport.height}px`
      box.style.width = `${viewport.width}px`
      box.style.height = `${viewport.height}px`
      box.style.setProperty('--total-scale-factor', String(scale))
      const task = page.render({
        canvas: target,
        viewport,
        transform: ratio === 1 ? undefined : [ratio, 0, 0, ratio, 0, 0],
      })
      render = task
      await task.promise
      if (cancelled) return
      const content = await page.getTextContent()
      layerDiv.replaceChildren()
      setNoText(!content.items.some((i) => 'str' in i && i.str.trim()))
      layer = new TextLayer({ textContentSource: content, container: layerDiv, viewport })
      await layer.render()
      if (!cancelled) setDrawn((n) => n + 1)
    })().catch(() => {})
    return () => {
      cancelled = true
      render?.cancel()
      layer?.cancel()
    }
  }, [doc, number, zoom, width])

  useLayoutEffect(() => {
    const root = text.current
    const box = wrap.current?.getBoundingClientRect()
    if (!root || !box || !drawn) return
    const pageText = root.textContent ?? ''
    let missing = 0
    const placed = marks
      .filter((m) => m.kind === 'DESTAQUE')
      .flatMap((mark) => {
        const at = locate(pageText, mark)
        const range = at && rangeFor(root, at.start, at.end)
        if (!range) {
          missing++
          return []
        }
        const rects = [...range.getClientRects()].filter((r) => r.width > 0 && r.height > 0)
        return [
          {
            mark,
            boxes: rects.map((r) => ({
              left: ((r.left - box.left) / box.width) * 100,
              top: ((r.top - box.top) / box.height) * 100,
              width: (r.width / box.width) * 100,
              height: (r.height / box.height) * 100,
            })),
          },
        ]
      })
    setBoxes(placed)
    setLost(missing)
  }, [drawn, marks])

  useEffect(() => {
    const root = text.current
    if (!root) return
    const sheet = document.createElement('div')
    sheet.className = css.sheet ?? ''
    const onChange = () => {
      holdSelection(root, sheet)
      const selection = window.getSelection()
      if (!selection || selection.isCollapsed || selection.rangeCount === 0) return onSelect(null)
      const range = selection.getRangeAt(0)
      if (!root.contains(range.startContainer) || !root.contains(range.endContainer)) return onSelect(null)
      const pageText = root.textContent ?? ''
      const start = offsetIn(root, range.startContainer, range.startOffset)
      const end = offsetIn(root, range.endContainer, range.endOffset)
      if (end <= start || !pageText.slice(start, end).trim()) return onSelect(null)
      onSelect({ page: number, ...capture(pageText, start, end) })
    }
    document.addEventListener('selectionchange', onChange)
    return () => {
      document.removeEventListener('selectionchange', onChange)
      sheet.remove()
    }
  }, [number, onSelect])

  return (
    <div ref={frame} className={css.frame}>
      {noText && (
        <p className={css.warning}>Esta página é só imagem: não dá para buscar nem destacar trecho nela.</p>
      )}
      {lost > 0 && (
        <p className={css.warning}>
          {lost === 1 ? 'Um destaque desta página' : `${lost} destaques desta página`} não foi encontrado no
          texto deste arquivo. Ele continua na lista ao lado.
        </p>
      )}
      <div ref={wrap} className={css.page} data-page={number}>
        <canvas ref={canvas} />
        {boxes.flatMap(({ mark, boxes: list }) =>
          list.map((b, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: retângulos de um destaque, na ordem do texto
              key={`${mark.id}-${i}`}
              className={css.mark}
              data-color={mark.color}
              data-mark={mark.id}
              style={{ left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%` }}
            />
          )),
        )}
        <div ref={text} className={`textLayer ${css.text}`} />
      </div>
    </div>
  )
}

function SearchPanel({ sourceId, onGo }: { sourceId: string; onGo: (page: number) => void }) {
  const [query, setQuery] = useState('')
  const find = useMutation({
    mutationFn: async (q: string): Promise<ShelfSearch> =>
      unwrap(
        await api.GET('/api/v1/library/{sourceId}/search', { params: { path: { sourceId }, query: { q } } }),
      ),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (query.trim().length >= 2) find.mutate(query.trim())
  }
  return (
    <section className={css.panel} aria-labelledby="buscar">
      <h2 id="buscar">Buscar no texto</h2>
      <form onSubmit={submit} className={css.searchForm}>
        <input
          type="search"
          aria-labelledby="buscar"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="músculo, nervo, página…"
        />
        <button type="submit" className={formCss.secondary} aria-label="Buscar">
          <Search size={18} aria-hidden="true" />
        </button>
      </form>
      <FormError message={message(find.error)} />
      {find.data && (
        <div aria-live="polite">
          <p className={formCss.hint}>
            {find.data.matches.length === 0
              ? 'Nada encontrado.'
              : `${find.data.matches.length}${find.data.truncated ? '+' : ''} ${find.data.matches.length === 1 ? 'resultado' : 'resultados'}.`}
            {find.data.pagesWithoutText.length > 0 &&
              ` ${find.data.pagesWithoutText.length} ${find.data.pagesWithoutText.length === 1 ? 'página é' : 'páginas são'} só imagem e ${find.data.pagesWithoutText.length === 1 ? 'ficou' : 'ficaram'} fora da busca.`}
          </p>
          <ul className={css.results}>
            {find.data.matches.map((m, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: resultados fixos de uma busca
              <li key={i}>
                <button type="button" className={css.result} onClick={() => onGo(m.page)}>
                  <strong>p. {m.page}</strong> {m.snippet}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function MarksPanel(props: {
  sourceId: string
  marks: Mark[]
  current: number
  onGo: (page: number) => void
  onChanged: () => void
}) {
  const { sourceId, marks, current, onGo, onChanged } = props
  return (
    <section className={css.panel} aria-labelledby="marcacoes">
      <h2 id="marcacoes">Suas marcações ({marks.length})</h2>
      {marks.length === 0 && (
        <p className={formCss.hint}>Selecione um trecho para destacar, ou marque a página. Só você vê.</p>
      )}
      <ul className={css.marks}>
        {marks.map((mark) => (
          <MarkRow
            key={mark.id}
            sourceId={sourceId}
            mark={mark}
            here={mark.page === current}
            onGo={onGo}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </section>
  )
}

function MarkRow(props: {
  sourceId: string
  mark: Mark
  here: boolean
  onGo: (page: number) => void
  onChanged: () => void
}) {
  const { sourceId, mark, here, onGo, onChanged } = props
  const [note, setNote] = useState(mark.note ?? '')
  useEffect(() => setNote(mark.note ?? ''), [mark.note])
  const update = useMutation({
    mutationFn: async (change: { note?: string | null; color?: MarkColor }) =>
      unwrap(
        await api.PUT('/api/v1/library/{sourceId}/marks/{id}', {
          params: { path: { sourceId, id: mark.id } },
          body: {
            page: mark.page,
            kind: mark.kind,
            color: change.color ?? mark.color ?? undefined,
            note: change.note === undefined ? mark.note : change.note,
          },
        }),
      ),
    onSuccess: onChanged,
  })
  const remove = useMutation({ mutationFn: () => removeMark(sourceId, mark.id), onSuccess: onChanged })
  const label =
    mark.kind === 'DESTAQUE'
      ? `Destaque ${mark.color ? COLOR_LABELS[mark.color].toLowerCase() : ''}`
      : 'Marcador'
  return (
    <li className={css.markRow} data-color={mark.color ?? undefined} aria-current={here ? 'true' : undefined}>
      <p>
        <strong>p. {mark.page}</strong> · {label}
      </p>
      {mark.quote && <blockquote>{mark.quote}</blockquote>}
      <label className={formCss.field}>
        <span>Nota</span>
        <textarea value={note} maxLength={2000} rows={2} onChange={(e) => setNote(e.target.value)} />
      </label>
      <div className={css.rowActions}>
        {note !== (mark.note ?? '') && (
          <button
            type="button"
            className={ui.button}
            onClick={() => update.mutate({ note: note || null })}
            disabled={update.isPending}
          >
            Salvar nota
          </button>
        )}
        {mark.kind === 'DESTAQUE' && (
          <label className={css.colorPick}>
            <span className="sr-only">Cor</span>
            <select
              value={mark.color ?? 'AMARELO'}
              onChange={(e) => update.mutate({ color: e.target.value as MarkColor })}
            >
              {COLORS.map((c) => (
                <option key={c} value={c}>
                  {COLOR_LABELS[c]}
                </option>
              ))}
            </select>
          </label>
        )}
        {!here && (
          <button type="button" className={formCss.secondary} onClick={() => onGo(mark.page)}>
            Ir para a página
          </button>
        )}
        <button
          type="button"
          className={formCss.secondary}
          aria-label={`Apagar ${label.toLowerCase()} da página ${mark.page}`}
          onClick={() => remove.mutate()}
          disabled={remove.isPending}
        >
          <Trash2 size={18} aria-hidden="true" />
        </button>
      </div>
      <FormError message={message(update.error) ?? message(remove.error)} />
    </li>
  )
}

interface Entry {
  title: string
  page: number | null
  items: Entry[]
}

/** Índice do próprio PDF, quando ele tem. */
function Outline({ doc, onGo }: { doc: PDFDocumentProxy; onGo: (page: number) => void }) {
  const [entries, setEntries] = useState<Entry[]>([])
  useEffect(() => {
    let cancelled = false
    type Node = { title: string; dest: unknown; items: Node[] }
    const resolve = async (nodes: Node[] | null): Promise<Entry[]> =>
      Promise.all(
        (nodes ?? []).map(async (node) => {
          let page: number | null = null
          try {
            const dest = typeof node.dest === 'string' ? await doc.getDestination(node.dest) : node.dest
            const ref = Array.isArray(dest) ? dest[0] : null
            if (ref && typeof ref === 'object') page = (await doc.getPageIndex(ref as never)) + 1
            else if (typeof ref === 'number') page = ref + 1
          } catch {
            page = null
          }
          return { title: node.title, page, items: await resolve(node.items) }
        }),
      )
    void doc
      .getOutline()
      .then((outline) => resolve(outline as unknown as Node[]))
      .then((list) => !cancelled && setEntries(list))
    return () => {
      cancelled = true
    }
  }, [doc])
  if (entries.length === 0) return null
  const render = (list: Entry[]) => (
    <ul>
      {list.map((e, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: índice fixo do arquivo
        <li key={i}>
          {e.page ? (
            <button type="button" className={css.result} onClick={() => e.page && onGo(e.page)}>
              {e.title} <small>p. {e.page}</small>
            </button>
          ) : (
            e.title
          )}
          {e.items.length > 0 && render(e.items)}
        </li>
      ))}
    </ul>
  )
  return (
    <section className={css.panel} aria-labelledby="indice">
      <h2 id="indice">Índice</h2>
      <nav aria-labelledby="indice" className={css.outline}>
        {render(entries)}
      </nav>
    </section>
  )
}
