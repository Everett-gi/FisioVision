/*
 * O dia de estudo vira às 4h no fuso de quem estuda, como em `StudyDays.kt`: revisar à 1h da manhã ainda conta para o dia
 * anterior. Um dia é um texto "2026-12-25"; a ordem alfabética é a ordem do tempo.
 */
const ROLLOVER = 4
const HOUR = 3_600_000

const formats = new Map<string, Intl.DateTimeFormat>()
function format(zone: string): Intl.DateTimeFormat {
  let known = formats.get(zone)
  if (!known) {
    known = new Intl.DateTimeFormat('en-US', {
      timeZone: zone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    formats.set(zone, known)
  }
  return known
}

/** A hora do relógio de parede naquele fuso, como se fosse UTC. */
function wall(at: number, zone: string): number {
  const parts: Record<string, number> = {}
  for (const { type, value } of format(zone).formatToParts(at)) parts[type] = Number(value)
  const { year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0 } = parts
  return Date.UTC(year, month - 1, day, hour, minute, second)
}

export const dayOf = (at: number, zone: string) =>
  new Date(wall(at, zone) - ROLLOVER * HOUR).toISOString().slice(0, 10)

export const addDays = (day: string, count: number) =>
  new Date(Date.parse(`${day}T00:00:00Z`) + count * 24 * HOUR).toISOString().slice(0, 10)

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (24 * HOUR))

/** O instante em que o dia começa: 4h da manhã naquele fuso. */
export function startOf(day: string, zone: string): number {
  const wanted = Date.parse(`${day}T00:00:00Z`) + ROLLOVER * HOUR
  // O fuso pode mudar perto da data (horário de verão): a segunda conta usa o deslocamento da hora achada na primeira.
  let at = wanted
  for (let i = 0; i < 2; i++) at = wanted - (wall(at, zone) - at)
  return at
}
