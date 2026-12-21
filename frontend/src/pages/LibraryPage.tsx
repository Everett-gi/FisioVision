import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { BookOpen, Clapperboard, Dumbbell, Highlighter, Network, Stethoscope } from 'lucide-react'
import { meQuery, type Source, sourcesQuery } from '../api/client'
import { Notice, Skeleton } from '../ui/parts'
import { useAdmin } from './admin/AdminNav'
import css from './LibraryPage.module.css'

const TYPES: Record<Source['type'], string> = {
  LIVRO: 'Livro',
  APOSTILA: 'Apostila',
  AULA: 'Slides de aula',
  ARTIGO: 'Artigo',
  DOCUMENTO: 'Documento',
  MODELO_3D: 'Modelo 3D',
  SITE: 'Site',
}

const RIGHTS: Record<Source['rights'], string> = {
  RESERVADO: 'Direitos reservados. O app cita, não distribui o arquivo.',
  LICENCA_ABERTA: 'Licença aberta',
  NAO_INFORMADO: 'Direitos não informados. O app cita, não distribui o arquivo.',
}

function textCoverage({ pageCount, pagesWithoutText }: Source): string | undefined {
  if (!pageCount) return undefined
  if (!pagesWithoutText) return `${pageCount} páginas, todas com texto`
  if (pagesWithoutText === pageCount) return `${pageCount} páginas, nenhuma com texto`
  return `${pageCount} páginas, ${pagesWithoutText} sem texto`
}

export function LibraryPage() {
  const sources = useQuery(sourcesQuery)
  const me = useQuery(meQuery)
  return (
    <div className={css.page}>
      <header>
        <h1>Acervo</h1>
        <p className={css.lead}>
          De onde sai cada informação do app. Os PDFs com leitura liberada abrem aqui, com destaque e nota.
        </p>
        {me.data && (
          <p className={css.links}>
            <Link to="/acervo/marcacoes" search={{}} className={css.marksLink}>
              <Highlighter size={18} aria-hidden="true" /> Suas marcações
            </Link>
            <Link to="/videos" className={css.marksLink}>
              <Clapperboard size={18} aria-hidden="true" /> Vídeos
            </Link>
            <Link to="/mapas" className={css.marksLink}>
              <Network size={18} aria-hidden="true" /> Mapas e linhas do tempo
            </Link>
            <Link to="/casos" className={css.marksLink}>
              <Stethoscope size={18} aria-hidden="true" /> Casos clínicos
            </Link>
            <Link to="/protocolos" className={css.marksLink}>
              <Dumbbell size={18} aria-hidden="true" /> Protocolos de exercícios
            </Link>
          </p>
        )}
      </header>
      {sources.isPending && <Skeleton lines={8} label="Carregando o acervo" />}
      {sources.isError && (
        <Notice title="Não consegui carregar o acervo" retry={() => void sources.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {sources.data?.length === 0 && (
        <Notice title="O acervo está vazio">Cadastre as fontes em content/fontes.json.</Notice>
      )}
      <ul className={css.sources}>
        {sources.data?.map((source) => (
          <li key={source.id} id={source.id}>
            <SourceEntry source={source} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function SourceEntry({ source }: { source: Source }) {
  const me = useQuery(meQuery)
  const can = useAdmin()
  const imprint = [source.publisher, source.edition ?? source.year].filter(Boolean).join(', ')
  const facts = [
    ['Tipo', TYPES[source.type]],
    ['Publicação', imprint],
    ['ISBN', source.isbn],
    ['Extensão', textCoverage(source)],
    ['Uso', source.license ? `${RIGHTS[source.rights]}: ${source.license}` : RIGHTS[source.rights]],
    ['Leitura no app', source.readable ? `Liberada: ${source.readingBasis}` : undefined],
  ].filter(([, value]) => value)
  return (
    <article className={css.source}>
      <h2>{source.title}</h2>
      <p className={css.authors}>{source.authors ?? 'Autoria não identificada'}</p>
      <dl className={css.facts}>
        {facts.map(([term, value]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {source.note && <p className={css.note}>{source.note}</p>}
      {source.url && (
        <a href={source.url} rel="noreferrer">
          Ver a origem
        </a>
      )}
      {source.fileStored && (source.readable || can.content) && (
        <p>
          {me.data ? (
            <Link
              to="/acervo/ler/$sourceId"
              params={{ sourceId: source.id }}
              search={{}}
              className={css.read}
            >
              <BookOpen size={18} aria-hidden="true" /> Ler no app
              {!source.readable && ' (fechado para quem estuda)'}
            </Link>
          ) : (
            <>
              <Link to="/entrar" search={{}}>
                Entre
              </Link>{' '}
              para ler no app.
            </>
          )}
        </p>
      )}
    </article>
  )
}
