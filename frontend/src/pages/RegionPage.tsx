import { useQuery } from '@tanstack/react-query'
import { BookOpenText, Box, Layers } from 'lucide-react'
import { type Concept, catalogQuery, regionsQuery } from '../api/client'
import { Link, useParams } from '../nav'
import { formCss } from '../ui/forms'
import { ConceptName, Notice, PageTitle, Skeleton } from '../ui/parts'
import ui from '../ui/parts.module.css'
import { BodyFigure, ModelCredit } from './BodyFigure'
import css from './RegionPage.module.css'
import { citedIn } from './regionStats'

export function RegionPage() {
  const { regionId } = useParams('/regioes/:regionId')
  const regions = useQuery(regionsQuery)
  const catalog = useQuery(catalogQuery)
  const region = regions.data?.find((r) => r.id === regionId)

  if (regions.isPending || catalog.isPending) return <Skeleton lines={8} label="Carregando a região" />
  if (regions.isError || catalog.isError) {
    const retry = () => {
      void regions.refetch()
      void catalog.refetch()
    }
    return (
      <Notice title="Não consegui carregar esta região" retry={retry}>
        Confira sua conexão.
      </Notice>
    )
  }
  if (!region) {
    return (
      <Notice title="Esta região não existe">
        O corpo aqui é dividido em quatro. <Link to="/">Ver as regiões</Link>
      </Notice>
    )
  }

  const { bones, muscles, joints } = citedIn(catalog.data, regionId)
  return (
    <div className={css.page}>
      <div className={css.figure}>
        <BodyFigure highlighted={regionId} className={css.body} />
      </div>
      <div className={css.content}>
        <header className={css.header}>
          <PageTitle>{region.name}</PageTitle>
          <div className={css.actions}>
            <Link
              to="/laboratorio"
              search={{ regiao: regionId, camadas: 'esqueletico,muscular' }}
              className={ui.button}
            >
              <Box size={18} aria-hidden="true" /> Abrir em 3D
            </Link>
            <Link to="/estudar" search={{ regiao: regionId }} className={formCss.secondary}>
              <Layers size={18} aria-hidden="true" /> Revisar cartões desta região
            </Link>
            <Link to="/estudar/leitura" search={{ regiao: regionId }} className={formCss.secondary}>
              <BookOpenText size={18} aria-hidden="true" /> Só ler os cartões
            </Link>
          </div>
        </header>
        <Structures title="Ossos" concepts={bones} regionId={regionId} layers="esqueletico" />
        <Structures title="Músculos" concepts={muscles} regionId={regionId} layers="esqueletico,muscular" />
        <Structures
          title="Ligamentos e articulações"
          concepts={joints}
          regionId={regionId}
          layers="esqueletico,articular"
        />
        <section>
          <h2>Assuntos</h2>
          <p className={css.note}>Cada assunto abre quando tiver material revisado.</p>
          <ul className={css.topics}>
            {region.children.map((topic) => (
              <li key={topic.id}>{topic.name}</li>
            ))}
          </ul>
        </section>
        <ModelCredit />
      </div>
    </div>
  )
}

function Structures(props: { title: string; concepts: Concept[]; regionId: string; layers: string }) {
  const { title, concepts, regionId, layers } = props
  if (!concepts.length) return null
  const sorted = concepts.toSorted((a, b) =>
    (a.portugueseName?.name ?? '').localeCompare(b.portugueseName?.name ?? '', 'pt-BR', { numeric: true }),
  )
  return (
    <section>
      <h2>{title}</h2>
      <ul className={css.structures}>
        {sorted.map((concept) => (
          <li key={concept.id}>
            <Link to="/laboratorio" search={{ regiao: regionId, camadas: layers, estrutura: concept.id }}>
              <ConceptName concept={concept} />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
