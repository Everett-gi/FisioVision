import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { catalogQuery, regionsQuery } from '../api/client'
import { Link } from '../nav'
import { Notice, Skeleton } from '../ui/parts'
import { BodyFigure } from './BodyFigure'
import css from './HomePage.module.css'
import { citedIn, count } from './regionStats'

export function HomePage() {
  const regions = useQuery(regionsQuery)
  const catalog = useQuery(catalogQuery)
  const [pointed, setPointed] = useState<string>()

  return (
    <div className={css.page}>
      <header className={css.intro}>
        <h1>Que parte do corpo você vai estudar?</h1>
        <p>Cada nome em português mostra a fonte e a página de onde veio.</p>
      </header>

      <section className={css.stage} aria-label="Regiões do corpo">
        <BodyFigure highlighted={pointed} className={css.body} />
        {regions.isPending && <Skeleton label="Carregando regiões" />}
        {regions.isError && (
          <Notice title="Não consegui carregar as regiões" retry={() => void regions.refetch()}>
            Confira sua conexão.
          </Notice>
        )}
        {regions.data && (
          <ul className={css.regions}>
            {regions.data.map((region) => {
              const { bones, muscles } = citedIn(catalog.data, region.id)
              return (
                <li key={region.id}>
                  <Link
                    to="/regioes/:regionId"
                    params={{ regionId: region.id }}
                    className={pointed === region.id ? `${css.region} fita` : css.region}
                    onPointerEnter={() => setPointed(region.id)}
                    onPointerLeave={() => setPointed(undefined)}
                    onFocus={() => setPointed(region.id)}
                    onBlur={() => setPointed(undefined)}
                  >
                    <strong>{region.name}</strong>
                    {catalog.data && (
                      <span>
                        {count(bones.length, 'osso', 'ossos')}, {count(muscles.length, 'músculo', 'músculos')}
                      </span>
                    )}
                  </Link>
                </li>
              )
            })}
          </ul>
        )}
      </section>

      <p className={css.status}>
        Dá para{' '}
        <Link to="/estudar" search={{}}>
          revisar cartões
        </Link>
        ,{' '}
        <Link to="/estudar/leitura" search={{}}>
          ler os cartões sem pergunta
        </Link>
        ,{' '}
        <Link to="/questoes" search={{}}>
          responder questões
        </Link>
        , assistir aos{' '}
        <Link to="/videos" search={{}}>
          vídeos
        </Link>
        , ver{' '}
        <Link to="/mapas" search={{}}>
          mapas e linhas do tempo
        </Link>
        , treinar o raciocínio com{' '}
        <Link to="/casos" search={{}}>
          casos clínicos
        </Link>
        , estudar{' '}
        <Link to="/protocolos" search={{}}>
          protocolos de exercícios
        </Link>
        , explorar a anatomia em 3D e consultar o acervo e os PDFs liberados.
      </p>
    </div>
  )
}
