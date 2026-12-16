import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { ApiError, diagramQuery, diagramsQuery, regionsQuery } from '../api/client'
import { Choice } from '../study/StudyPage'
import { Notice, Skeleton } from '../ui/parts'
import { MapView, TimelineView } from './DiagramViews'
import css from './Maps.module.css'

/** Mapas e linhas do tempo publicados. Abertos como as fichas: não precisa de conta para ler. */
export function MapsPage() {
  const diagrams = useQuery(diagramsQuery)
  const regions = useQuery(regionsQuery)
  const [kind, setKind] = useState<'' | 'MAPA' | 'LINHA_DO_TEMPO'>('')
  const regionName = (id?: string | null) => regions.data?.find((r) => r.id === id)?.name
  const shown = (diagrams.data ?? []).filter((d) => !kind || d.kind === kind)
  return (
    <div className={css.page}>
      <header>
        <h1>Mapas e linhas do tempo</h1>
        <p className={css.lead}>
          Relações entre conceitos e sequências no tempo. Toda ligação diz o que significa, e cada afirmação
          cita a fonte e a página. Os dois têm versão em lista.
        </p>
      </header>
      {diagrams.isPending && <Skeleton lines={6} label="Carregando" />}
      {diagrams.isError && (
        <Notice title="Não consegui carregar" retry={() => void diagrams.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {diagrams.data?.length === 0 && (
        <p className={css.lead}>
          Ainda não há mapas publicados. Eles aparecem aqui quando o dono do app publicar.
        </p>
      )}
      {(diagrams.data?.length ?? 0) > 0 && (
        <fieldset className={css.choices}>
          <legend>Mostrar</legend>
          <Choice pressed={kind === ''} onClick={() => setKind('')}>
            Todos
          </Choice>
          <Choice pressed={kind === 'MAPA'} onClick={() => setKind('MAPA')}>
            Mapas
          </Choice>
          <Choice pressed={kind === 'LINHA_DO_TEMPO'} onClick={() => setKind('LINHA_DO_TEMPO')}>
            Linhas do tempo
          </Choice>
        </fieldset>
      )}
      <ul className={css.cards}>
        {shown.map((d) => (
          <li key={d.id}>
            <h2>
              <Link to="/mapas/$diagramId" params={{ diagramId: d.id }}>
                {d.title}
              </Link>
            </h2>
            <p className={css.lead}>
              {d.kind === 'MAPA'
                ? `Mapa · ${d.body.nodes.length} conceitos`
                : `Linha do tempo · ${d.body.events.length} eventos`}
              {regionName(d.regionId) && ` · ${regionName(d.regionId)}`}
            </p>
            {d.description && <p>{d.description}</p>}
          </li>
        ))}
      </ul>
    </div>
  )
}

export function DiagramPage() {
  const { diagramId } = useParams({ from: '/mapas/$diagramId' })
  const diagram = useQuery(diagramQuery(diagramId))
  if (diagram.isPending) return <Skeleton lines={8} label="Carregando" />
  if (diagram.isError) {
    const missing = diagram.error instanceof ApiError && diagram.error.status === 404
    return (
      <Notice title={missing ? 'Não está no ar' : 'Não consegui carregar'}>
        <Link to="/mapas">Voltar aos mapas</Link>
      </Notice>
    )
  }
  const d = diagram.data
  return (
    <div className={css.wide}>
      <header>
        <p>
          <Link to="/mapas">Mapas e linhas do tempo</Link>
        </p>
        <h1>{d.title}</h1>
        {d.description && <p className={css.lead}>{d.description}</p>}
      </header>
      {d.kind === 'MAPA' ? <MapView body={d.body} /> : <TimelineView body={d.body} />}
    </div>
  )
}
