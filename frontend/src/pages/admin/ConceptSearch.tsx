import { useQuery } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { catalogQuery } from '../../api/client'
import { displayName, normalize } from '../../lab/anatomy'
import { ConceptName } from '../../ui/parts'
import ad from './admin.module.css'

/** Busca de estrutura do laboratório 3D pelo nome, sem acento e em qualquer língua do catálogo. */
export function ConceptSearch({ labelledBy, onPick }: { labelledBy: string; onPick: (id: string) => void }) {
  const catalog = useQuery(catalogQuery)
  const [query, setQuery] = useState('')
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
    <>
      <input
        type="search"
        aria-labelledby={labelledBy}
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
                  onPick(c.id)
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
  )
}
