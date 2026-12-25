import { useQuery } from '@tanstack/react-query'
import {
  BookOpenText,
  Box,
  Clapperboard,
  Dumbbell,
  Layers,
  LibraryBig,
  ListChecks,
  type LucideIcon,
  Network,
  Play,
  Stethoscope,
} from 'lucide-react'
import { type CSSProperties, useState } from 'react'
import { catalogQuery, meQuery, overviewQuery, quizOverviewQuery, regionsQuery } from '../api/client'
import { Link } from '../nav'
import { Notice, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import { BodyFigure, ModelCredit, SPOTS } from './BodyFigure'
import css from './HomePage.module.css'
import { citedIn, count } from './regionStats'

export function HomePage() {
  const me = useQuery(meQuery)
  return (
    <div className={css.page}>
      <header className={css.intro}>
        <h1>Que parte do corpo você vai estudar?</h1>
        <p>Cada nome em português mostra a fonte e a página de onde veio.</p>
      </header>
      <Plate />
      <div className={css.side}>
        {me.data && <Today />}
        <Contents />
      </div>
    </div>
  )
}

/** Prancha de atlas: o corpo, e uma linha de chamada de cada região até o nome dela. */
function Plate() {
  const regions = useQuery(regionsQuery)
  const catalog = useQuery(catalogQuery)
  const [pointed, setPointed] = useState<string>()
  return (
    <div className={css.plate}>
      <section className={css.sheet} aria-label="Regiões do corpo">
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
              const { y, muscle, bone } = SPOTS[region.id] ?? { y: 0.5, muscle: 0.5, bone: 0.5 }
              return (
                <li key={region.id} style={{ '--y': y, '--muscle': muscle, '--bone': bone } as CSSProperties}>
                  <Link
                    to="/regioes/:regionId"
                    params={{ regionId: region.id }}
                    className={css.region}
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
      <ModelCredit />
    </div>
  )
}

/** O que vence hoje e a prova que ficou no meio. Sem número inventado: enquanto não chega, não aparece. */
function Today() {
  const study = useQuery(overviewQuery({}))
  const quiz = useQuery(quizOverviewQuery({}))
  const open = quiz.data?.open[0]
  if (!study.data || (study.data.total === 0 && !open)) return null
  const { learning, review, new: fresh } = study.data.counts
  const waiting = learning + review
  return (
    <section className={css.today} aria-labelledby="hoje">
      <h2 id="hoje">Hoje</h2>
      {study.data.total > 0 && (
        <>
          <p>
            {waiting + fresh === 0
              ? 'Os cartões de hoje acabaram.'
              : [
                  waiting > 0 && count(waiting, 'cartão para rever', 'cartões para rever'),
                  fresh > 0 && count(fresh, 'cartão novo', 'cartões novos'),
                ]
                  .filter(Boolean)
                  .join(' e ')}
          </p>
          {waiting + fresh > 0 && (
            <Link to="/estudar/sessao" search={{}} className={ui.button}>
              <Play size={18} aria-hidden="true" /> Começar a revisão
            </Link>
          )}
        </>
      )}
      {open && (
        <p className={css.open}>
          <Link to="/questoes/tentativa/:attemptId" params={{ attemptId: open.id }}>
            Continuar {open.title}
          </Link>{' '}
          <span>
            {open.answered} de {open.total} respondidas
          </span>
        </p>
      )}
    </section>
  )
}

const CONTENTS: {
  to:
    | '/estudar'
    | '/estudar/leitura'
    | '/questoes'
    | '/laboratorio'
    | '/mapas'
    | '/casos'
    | '/protocolos'
    | '/videos'
    | '/acervo'
  name: string
  about: string
  Icon: LucideIcon
}[] = [
  { to: '/estudar', name: 'Cartões de revisão', about: 'Cada um volta perto de você esquecer', Icon: Layers },
  {
    to: '/estudar/leitura',
    name: 'Cartões de leitura',
    about: 'Sem pergunta e sem nota',
    Icon: BookOpenText,
  },
  {
    to: '/questoes',
    name: 'Questões e simulados',
    about: 'Correção com a fonte e a página',
    Icon: ListChecks,
  },
  {
    to: '/laboratorio',
    name: 'Laboratório 3D',
    about: 'O corpo por camadas, para girar e cortar',
    Icon: Box,
  },
  { to: '/mapas', name: 'Mapas e linhas do tempo', about: 'Como os conceitos se ligam', Icon: Network },
  {
    to: '/casos',
    name: 'Casos clínicos',
    about: 'A história vem aos poucos, e você decide',
    Icon: Stethoscope,
  },
  {
    to: '/protocolos',
    name: 'Protocolos de exercícios',
    about: 'Fase por fase, como na diretriz',
    Icon: Dumbbell,
  },
  { to: '/videos', name: 'Vídeos', about: 'Com legenda e transcrição', Icon: Clapperboard },
  { to: '/acervo', name: 'Acervo', about: 'De onde sai cada informação', Icon: LibraryBig },
]

/** O sumário do atlas: tudo que dá para fazer, numa lista que se lê de cima a baixo. */
function Contents() {
  return (
    <section aria-labelledby="sumario">
      <h2 id="sumario">Sumário</h2>
      <ul className={css.contents}>
        {CONTENTS.map(({ to, name, about, Icon }) => (
          <li key={to}>
            <Link to={to} search={{}}>
              <Icon size={20} aria-hidden="true" />
              <strong>{name}</strong>
              <span>{about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
