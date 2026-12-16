/** Uma fala da legenda, em milissegundos. */
export interface Cue {
  start: number
  end: number
  text: string
}

const TIME = /(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{3})/

function toMs(value: string): number | null {
  const match = TIME.exec(value.trim())
  if (!match) return null
  const [, h, m, s, ms] = match
  return ((Number(h ?? 0) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number(ms)
}

/** Lê as falas de um WebVTT para a transcrição. Etiquetas como <i> e <v Nome> saem do texto. */
export function parseVtt(vtt: string): Cue[] {
  const cues: Cue[] = []
  for (const block of vtt.replace(/\r/g, '').split(/\n{2,}/)) {
    const lines = block.split('\n')
    const at = lines.findIndex((line) => line.includes('-->'))
    if (at < 0) continue
    const [from, to] = (lines[at] ?? '').split('-->')
    const start = toMs(from ?? '')
    const end = toMs((to ?? '').trim().split(/\s+/)[0] ?? '')
    const text = lines
      .slice(at + 1)
      .join(' ')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim()
    if (start !== null && end !== null && text) cues.push({ start, end, text })
  }
  return cues
}

/** "1:05" ou "1:02:05". */
export function clockOf(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

/** Lê "1:05", "1:02:05" ou "65" (segundos). Inválido: nulo. */
export function parseClock(value: string): number | null {
  const parts = value.trim().split(':')
  if (parts.length > 3 || parts.some((p) => !/^\d+$/.test(p))) return null
  const seconds = parts.reduce((total, p) => total * 60 + Number(p), 0)
  return seconds * 1000
}
