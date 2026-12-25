import type { Attachment, Concept, PublishedEntry } from '../api/client'
import { type Glossary, linkify } from './links'

export type AttachmentKind = 'origem' | 'insercao'

/**
 * O modelo mostra onde o músculo se prende, mas não diz o que é origem e o que é inserção.
 * Quem diz é a ficha publicada, com fonte: o osso citado em "origem" ou em "inserção".
 */
export function kindsFrom(
  fichas: readonly PublishedEntry[],
  attachments: readonly Attachment[],
  concepts: ReadonlyMap<string, Concept>,
  glossary: Glossary,
): Map<string, AttachmentKind> {
  const kinds = new Map<string, AttachmentKind>()
  const byMuscle = Map.groupBy(attachments, (a) => a.muscleId)
  for (const { conceptId, fields } of fichas) {
    const own = byMuscle.get(conceptId)
    if (!own) continue
    const origin = placesIn(fields.origem, glossary, concepts)
    const insertion = placesIn(fields.insercao, glossary, concepts)
    for (const attachment of own) {
      const [from, to] = [origin.get(attachment.boneId), insertion.get(attachment.boneId)]
      if (from && !to) kinds.set(attachment.id, 'origem')
      else if (to && !from) kinds.set(attachment.id, 'insercao')
      else if (from && to) {
        // Os dois no mesmo osso: decide o acidente citado que está mais perto da área pintada.
        const [near, far] = [closest(attachment, from), closest(attachment, to)]
        if (near !== far) kinds.set(attachment.id, near < far ? 'origem' : 'insercao')
      }
    }
  }
  return kinds
}

type Point = { x: number; y: number; z: number }

/** Ossos citados no texto e, de cada um, os pontos dos acidentes citados. */
function placesIn(text: string | undefined, glossary: Glossary, concepts: ReadonlyMap<string, Concept>) {
  const places = new Map<string, Point[]>()
  for (const { target } of linkify(text ?? '', glossary)) {
    if (!target) continue
    const points = places.get(target.estrutura) ?? []
    const at = concepts.get(target.estrutura)?.landmarks.find((l) => l.id === target.acidente)?.at
    if (at) points.push(at)
    places.set(target.estrutura, points)
  }
  return places
}

/** Os acidentes só têm ponto do lado direito; a área do lado esquerdo é comparada pelo espelho. */
const closest = ({ at }: Attachment, points: readonly Point[]) =>
  Math.min(...points.map((p) => Math.hypot(Math.abs(at.x) - Math.abs(p.x), at.y - p.y, at.z - p.z)))

export interface Grouped {
  origem: string[]
  insercao: string[]
  /** Presos ali, mas sem ficha que diga qual das duas é. */
  fixacao: string[]
}

/** Músculos de um osso ou ossos de um músculo, separados pelo que a ficha diz. */
export function groupAttachments(
  attachments: readonly Attachment[],
  kinds: ReadonlyMap<string, AttachmentKind>,
  other: 'muscleId' | 'boneId',
): Grouped {
  const groups = { origem: new Set<string>(), insercao: new Set<string>(), fixacao: new Set<string>() }
  for (const attachment of attachments) groups[kinds.get(attachment.id) ?? 'fixacao'].add(attachment[other])
  const known = new Set([...groups.origem, ...groups.insercao])
  return {
    origem: [...groups.origem],
    insercao: [...groups.insercao],
    fixacao: [...groups.fixacao].filter((id) => !known.has(id)),
  }
}
