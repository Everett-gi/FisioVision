import { useQuery } from '@tanstack/react-query'
import { useMemo } from 'react'
import { type Catalog, catalogQuery } from '../api/client'
import { buildGlossary, type Glossary, linkify } from '../lab/links'
import { Link } from '../nav'
import css from './parts.module.css'

const glossaries = new WeakMap<Catalog, Glossary>()
function glossaryOf(catalog: Catalog): Glossary {
  const known = glossaries.get(catalog) ?? buildGlossary(catalog)
  glossaries.set(catalog, known)
  return known
}

/**
 * Texto em que o nome de osso, músculo, ligamento ou acidente ósseo leva a ele no laboratório 3D.
 * Enquanto o catálogo não chega, ou se ele falhar, é só o texto. `except`: estrutura que não precisa de link aqui.
 */
export function LinkedText({ text, except }: { text: string; except?: string }) {
  const { data } = useQuery(catalogQuery)
  const pieces = useMemo(
    () => (data ? linkify(text, glossaryOf(data)) : [{ text, target: undefined }]),
    [data, text],
  )
  let at = 0
  return pieces.map((piece) => {
    const key = at
    at += piece.text.length
    if (!piece.target || (piece.target.estrutura === except && !piece.target.acidente)) return piece.text
    return (
      <Link key={key} to="/laboratorio" search={piece.target} className={css.term}>
        {piece.text}
      </Link>
    )
  })
}
