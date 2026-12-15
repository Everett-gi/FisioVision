import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { regionsQuery, type StudyStats, statsQuery } from '../api/client'
import { Notice, Skeleton } from '../ui/parts'
import css from './Study.module.css'
import { NeedsAccount } from './StudyPage'
import { minutes } from './words'

export function ProgressPage() {
  return (
    <NeedsAccount>
      <Progress />
    </NeedsAccount>
  )
}

function Progress() {
  const stats = useQuery(statsQuery)
  return (
    <div className={css.page}>
      <header className={css.header}>
        <div>
          <h1>Seu progresso</h1>
          <p className={css.lead}>
            Contagens dos últimos 90 dias. Velocidade não entra em nada aqui: responder rápido não quer dizer
            saber.
          </p>
        </div>
        <Link to="/estudar" search={{}} className={css.quietLink}>
          Voltar ao estudo
        </Link>
      </header>
      {stats.isPending && <Skeleton lines={8} label="Carregando seu progresso" />}
      {stats.isError && (
        <Notice title="Não consegui carregar seu progresso" retry={() => void stats.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {stats.data && <Report stats={stats.data} />}
    </div>
  )
}

const percent = (part: number, whole: number) => `${Math.round((part / whole) * 100)}%`

function Report({ stats }: { stats: StudyStats }) {
  const regions = useQuery(regionsQuery)
  const regionName = (id: string) => regions.data?.find((r) => r.id === id)?.name ?? id
  const since = (days: number) => {
    const limit = new Date()
    limit.setDate(limit.getDate() - days + 1)
    const from = limit.toISOString().slice(0, 10)
    return stats.days.filter((d) => d.day >= from)
  }
  const sum = (days: typeof stats.days) => days.reduce((a, d) => a + d.answers, 0)
  const lastDays = since(14)
  const max = Math.max(1, ...lastDays.map((d) => d.answers))

  if (stats.days.length === 0) {
    return (
      <p className={css.empty}>
        Nenhuma resposta ainda.{' '}
        <Link to="/estudar" search={{}}>
          Comece pelos cartões de hoje
        </Link>
        .
      </p>
    )
  }
  return (
    <>
      <section aria-labelledby="ritmo" className={css.block}>
        <h2 id="ritmo">Respostas</h2>
        <dl className={css.counts}>
          <div>
            <dt>Últimos 7 dias</dt>
            <dd>{sum(since(7))}</dd>
          </div>
          <div>
            <dt>Últimos 30 dias</dt>
            <dd>{sum(since(30))}</dd>
          </div>
          <div>
            <dt>Para revisar agora</dt>
            <dd>{stats.dueNow}</dd>
          </div>
          <div>
            <dt>Atrasadas</dt>
            <dd>{stats.overdue}</dd>
          </div>
        </dl>
        {lastDays.length > 0 && (
          <div className={css.forecast}>
            <h3>Dias com estudo nas últimas duas semanas</h3>
            <ul>
              {lastDays.map((d) => (
                <li key={d.day}>
                  <span>
                    {new Date(`${d.day}T12:00:00`).toLocaleDateString('pt-BR', {
                      day: 'numeric',
                      month: 'short',
                    })}
                  </span>
                  <span className={css.bar} aria-hidden="true">
                    <span style={{ inlineSize: `${(d.answers / max) * 100}%` }} />
                  </span>
                  <span>
                    {d.answers}
                    {d.newCards > 0 && <small> ({d.newCards} novos)</small>}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      <section aria-labelledby="regioes" className={css.block}>
        <h2 id="regioes">Lembrança por região</h2>
        <p className={css.hint}>
          Revisões dos últimos 30 dias em que você não marcou "Errei". O primeiro contato com o cartão não
          conta.
        </p>
        {stats.regions.length === 0 ? (
          <p className={css.empty}>Ainda não houve revisão de cartão já aprendido.</p>
        ) : (
          <Scroller label="Tabela de lembrança por região">
            <table className={css.table}>
              <thead>
                <tr>
                  <th scope="col">Região</th>
                  <th scope="col">Revisões</th>
                  <th scope="col">Lembrou</th>
                </tr>
              </thead>
              <tbody>
                {stats.regions.map((r) => (
                  <tr key={r.regionId}>
                    <th scope="row">{regionName(r.regionId)}</th>
                    <td>{r.reviews}</td>
                    <td>
                      {r.recalled} ({percent(r.recalled, r.reviews)})
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Scroller>
        )}
      </section>

      <section aria-labelledby="dificeis" className={css.block}>
        <h2 id="dificeis">Estruturas mais difíceis</h2>
        {stats.hardest.length === 0 ? (
          <p className={css.empty}>
            Nenhuma com erros repetidos. Aparece aqui a estrutura com quatro ou mais respostas e algum
            "Errei".
          </p>
        ) : (
          <ul className={css.list}>
            {stats.hardest.map((h) => (
              <li key={h.conceptId}>
                <Link to="/laboratorio" search={{ estrutura: h.conceptId }}>
                  {h.structure.lang === 'pt-BR' ? (
                    h.structure.text
                  ) : (
                    <i lang={h.structure.lang}>{h.structure.text}</i>
                  )}
                </Link>
                <small>
                  {' '}
                  errou {h.forgotten} de {h.answers}
                </small>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sessoes" className={css.block}>
        <h2 id="sessoes">Sessões recentes</h2>
        <Scroller label="Tabela de sessões recentes">
          <table className={css.table}>
            <thead>
              <tr>
                <th scope="col">Quando</th>
                <th scope="col">Respostas</th>
                <th scope="col">Errei / Difícil / Bom / Fácil</th>
                <th scope="col">Tempo</th>
              </tr>
            </thead>
            <tbody>
              {stats.sessions.map((s) => (
                <tr key={s.id}>
                  <th scope="row">
                    {new Date(s.startedAt).toLocaleString('pt-BR', {
                      dateStyle: 'short',
                      timeStyle: 'short',
                    })}
                  </th>
                  <td>{s.answers}</td>
                  <td>
                    {s.again} / {s.hard} / {s.good} / {s.easy}
                  </td>
                  <td>{minutes(s.studyMs)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Scroller>
      </section>
    </>
  )
}

/** Tabela larga rola de lado no celular; quem usa teclado precisa focar a área para rolar. */
function Scroller({ label, children }: { label: string; children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: área rolável precisa de foco pelo teclado (axe scrollable-region-focusable)
    <section className={css.tableWrap} aria-label={label} tabIndex={0}>
      {children}
    </section>
  )
}
