import { X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Concept } from '../../api/client'
import { displayName, search, systemOfConcept } from '../anatomy'
import { useLab } from '../store'
import { systemColor } from '../systems'
import css from './Panels.module.css'
import { Swatch } from './parts'

/** Busca por cima do palco: digita, desce com a seta, escolhe com Enter. */
export function SearchBox({ concepts, onClose }: { concepts: readonly Concept[]; onClose: () => void }) {
  const [text, setText] = useState('')
  const [at, setAt] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const select = useLab((state) => state.select)
  const found = useMemo(() => search(concepts, text), [concepts, text])
  useEffect(() => input.current?.focus(), [])
  useEffect(() => {
    list.current?.children[at]?.scrollIntoView({ block: 'nearest' })
  }, [at])

  const choose = (index: number) => {
    const item = found[index]
    if (!item) return
    select(item.concept.id, undefined, item.landmark?.id)
    onClose()
  }

  return (
    <div className={css.search}>
      <div className={css.searchField}>
        <input
          ref={input}
          type="search"
          role="combobox"
          aria-label="Buscar estrutura"
          aria-expanded={found.length > 0}
          aria-controls="achados"
          aria-activedescendant={found.length ? `achado-${at}` : undefined}
          value={text}
          placeholder="úmero, trocanter maior, nervo mediano"
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setText(event.target.value)
            setAt(0)
          }}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') setAt(Math.min(at + 1, found.length - 1))
            else if (event.key === 'ArrowUp') setAt(Math.max(at - 1, 0))
            else if (event.key === 'Enter') choose(at)
            else if (event.key === 'Escape') onClose()
            else return
            event.preventDefault()
            event.stopPropagation()
          }}
        />
        <button type="button" aria-label="Fechar a busca" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      {text.trim() && !found.length && (
        <p className={css.nothing}>Nada com “{text.trim()}”. Tente o nome em latim ou só uma parte dele.</p>
      )}
      <div ref={list} id="achados" role="listbox" aria-label="Estruturas encontradas" hidden={!found.length}>
        {found.map(({ concept, landmark }, index) => {
          const name = displayName(concept)
          return (
            // biome-ignore lint/a11y/useKeyWithClickEvents: o teclado é tratado no campo, como em toda combobox
            <div
              key={landmark?.id ?? concept.id}
              id={`achado-${index}`}
              role="option"
              tabIndex={-1}
              aria-selected={index === at}
              onClick={() => choose(index)}
              onPointerMove={() => index !== at && setAt(index)}
            >
              <Swatch color={systemColor(systemOfConcept(concept))} />
              <span>
                {landmark ? landmark.name : <span lang={name.lang}>{name.text}</span>}{' '}
                <small>
                  {landmark
                    ? `em ${name.text}`
                    : name.lang === 'pt-BR' && <i lang="la">{concept.latinName}</i>}
                </small>
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
