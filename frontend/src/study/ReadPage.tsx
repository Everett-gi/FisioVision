import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Box } from 'lucide-react'
import { useEffect, useMemo, useRef } from 'react'
import { type Concept, catalogQuery, fichaQuery, fichasQuery, regionsQuery } from '../api/client'
import { displayName, systemOfConcept } from '../lab/anatomy'
import { SYSTEM_IDS, SYSTEMS, type SystemId, systemName } from '../lab/systems'
import { Link, useNavigate, useSearch } from '../nav'
import { FICHA_FIELDS } from '../pages/admin/fields'
import { FichaNotes } from '../ui/FichaNotes'
import { formCss } from '../ui/forms'
import { LinkedText } from '../ui/LinkedText'
import { Citation, ConceptName, Notice, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import { useSourcesShown } from '../ui/sources'
import css from './Study.module.css'
import { Choice } from './StudyPage'

/** Cartões só de leitura: a ficha publicada inteira, sem pergunta, nota nem limite por dia. Não pede conta. */
export function ReadPage() {
  const search = useSearch('/estudar/leitura')
  const navigate = useNavigate()
  const fichas = useQuery(fichasQuery)
  const catalog = useQuery(catalogQuery)
  const regions = useQuery(regionsQuery)

  const all = useMemo(() => {
    const concepts = new Map(catalog.data?.concepts.map((c) => [c.id, c]))
    return (fichas.data ?? [])
      .map(({ conceptId }) => concepts.get(conceptId))
      .filter((concept) => concept !== undefined)
      .toSorted((a, b) => displayName(a).text.localeCompare(displayName(b).text, 'pt-BR', { numeric: true }))
  }, [fichas.data, catalog.data])

  if (fichas.isPending || catalog.isPending) return <Skeleton lines={8} label="Carregando os cartões" />
  if (fichas.isError || catalog.isError) {
    const retry = () => {
      void fichas.refetch()
      void catalog.refetch()
    }
    return (
      <Notice title="Não consegui carregar os cartões" retry={retry}>
        Confira sua conexão.
      </Notice>
    )
  }

  const inSystem = all.filter((concept) => !search.sistema || systemOfConcept(concept) === search.sistema)
  const cards = inSystem.filter((concept) => !search.regiao || concept.regionId === search.regiao)
  const index = Math.max(
    cards.findIndex((concept) => concept.id === search.estrutura),
    0,
  )
  const card = cards[index]
  const open = (next: { regiao?: string; sistema?: SystemId; estrutura?: string }) =>
    void navigate({ to: '/estudar/leitura', search: next, replace: true })
  const { regiao, sistema } = search
  const go = (step: -1 | 1) => {
    const next = cards[(index + step + cards.length) % cards.length]
    if (next) open({ regiao, sistema, estrutura: next.id })
  }

  return (
    <div className={css.page}>
      <header>
        <h1>Cartões de leitura</h1>
        <p className={css.lead}>
          Só informação: sem pergunta e sem nota. Toque no nome de uma estrutura para ver onde ela fica.
        </p>
      </header>

      <section className={css.filters} aria-label="Escolher cartões">
        <fieldset className={css.choices}>
          <legend>Região</legend>
          <Choice pressed={!regiao} onClick={() => open({ sistema })}>
            Todas <small>{inSystem.length}</small>
          </Choice>
          {(regions.data ?? []).map((region) => {
            const n = inSystem.filter((concept) => concept.regionId === region.id).length
            return (
              <Choice
                key={region.id}
                pressed={regiao === region.id}
                onClick={() => open({ regiao: region.id, sistema })}
                disabled={n === 0}
              >
                {region.name} <small>{n}</small>
              </Choice>
            )
          })}
        </fieldset>
        <label className={formCss.field}>
          <span>Sistema</span>
          <select
            className={css.select}
            value={sistema ?? ''}
            onChange={(e) => open({ regiao, sistema: SYSTEM_IDS.find((id) => id === e.target.value) })}
          >
            <option value="">Todos</option>
            {SYSTEMS.filter(({ id }) => all.some((concept) => systemOfConcept(concept) === id)).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        {card && (
          <label className={formCss.field}>
            <span>Ir para</span>
            <select
              className={css.select}
              value={card.id}
              onChange={(e) => open({ regiao, sistema, estrutura: e.target.value })}
            >
              {cards.map((concept) => (
                <option key={concept.id} value={concept.id}>
                  {displayName(concept).text}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {card ? (
        <Reading
          key={card.id}
          concept={card}
          place={`${index + 1} de ${cards.length}`}
          moved={Boolean(search.estrutura)}
          go={cards.length > 1 ? go : undefined}
        />
      ) : (
        <p className={css.empty}>
          {all.length
            ? 'Nenhum cartão publicado com esse filtro ainda.'
            : 'Ainda não há cartões publicados. Eles aparecem aqui quando a ficha da estrutura é publicada.'}
        </p>
      )}
    </div>
  )
}

function Reading(props: { concept: Concept; place: string; moved: boolean; go?: (step: -1 | 1) => void }) {
  const { concept, place, moved, go } = props
  const sources = useSourcesShown()
  const query = useQuery(fichaQuery(concept.id))
  const ficha = query.data
  const heading = useRef<HTMLHeadingElement>(null)
  // Ao trocar de cartão o foco vai para o nome dele; ao abrir a página, não.
  useEffect(() => {
    if (moved) heading.current?.focus({ preventScroll: true })
  }, [moved])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes((e.target as HTMLElement).tagName)) return
      if (e.key === 'ArrowLeft') go?.(-1)
      if (e.key === 'ArrowRight') go?.(1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  return (
    <article className={css.card} aria-labelledby="cartao">
      <div className={css.front}>
        <p className={css.kind}>
          {systemName(systemOfConcept(concept))} · {place}
        </p>
        <h2 id="cartao" ref={heading} tabIndex={-1} className={css.title}>
          <ConceptName concept={concept} />
        </h2>
        {concept.latinName && (
          <p className={css.hint}>
            <i lang="la">{concept.latinName}</i>
          </p>
        )}
      </div>

      {query.isPending && <Skeleton lines={4} label="Carregando a ficha" />}
      {query.isError && (
        <Notice title="Não consegui carregar esta ficha" retry={() => void query.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      <dl className={css.facts}>
        {FICHA_FIELDS.filter(([key]) => ficha?.fields[key]).map(([key, label]) => (
          <div key={key}>
            <dt>{label}</dt>
            <dd>
              <LinkedText text={ficha?.fields[key] ?? ''} except={concept.id} />
              {sources &&
                ficha?.references
                  .filter((r) => r.field === key)
                  .map((r) => (
                    <span key={`${r.sourceId}-${r.pageStart}`} className={css.factSource}>
                      <Citation sourceId={r.sourceId} page={r.pageStart} end={r.pageEnd} />
                    </span>
                  ))}
            </dd>
          </div>
        ))}
        {concept.landmarks.length > 0 && (
          <div>
            <dt>Acidentes</dt>
            <dd>
              {concept.landmarks.map((l, i) => (
                <span key={l.id}>
                  {i > 0 && '; '}
                  <Link
                    to="/laboratorio"
                    search={{ estrutura: concept.id, acidente: l.id }}
                    className={ui.term}
                  >
                    {l.name}
                  </Link>
                </span>
              ))}
              .
            </dd>
          </div>
        )}
      </dl>

      {ficha && <FichaNotes ficha={ficha} />}

      <Link to="/laboratorio" search={{ estrutura: concept.id }} className={css.quietLink}>
        <Box size={18} aria-hidden="true" /> Ver no laboratório 3D
      </Link>

      {go && (
        <div className={css.actions}>
          <button type="button" className={formCss.secondary} onClick={() => go(-1)}>
            <ArrowLeft size={18} aria-hidden="true" /> Anterior
          </button>
          <button type="button" className={ui.button} onClick={() => go(1)}>
            Próximo <ArrowRight size={18} aria-hidden="true" />
          </button>
          <p className={`${css.hint} com-mouse`}>Atalho: setas do teclado.</p>
        </div>
      )}
    </article>
  )
}
