import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import type { ReactNode } from 'react'
import { type QuestionType, type QuizStats, quizStatsQuery, regionsQuery } from '../api/client'
import css from '../study/Study.module.css'
import { NeedsAccount } from '../study/StudyPage'
import { Notice, Skeleton } from '../ui/parts'
import q from './Quiz.module.css'
import { MODE_LABELS, percent, score, TYPE_LABELS, WHOLE_BODY, when } from './words'

export function QuizStatsPage() {
  return (
    <NeedsAccount>
      <Stats />
    </NeedsAccount>
  )
}

function Stats() {
  const stats = useQuery(quizStatsQuery)
  return (
    <div className={css.page}>
      <header className={css.header}>
        <div>
          <h1>Seu desempenho nas questões</h1>
          <p className={css.lead}>
            Conta cada questão corrigida: as do modo estudo na hora, as de prova ao finalizar. Sem resposta
            conta como errada.
          </p>
        </div>
        <Link to="/questoes" className={css.quietLink}>
          Voltar às questões
        </Link>
      </header>
      {stats.isPending && <Skeleton lines={8} label="Carregando seu desempenho" />}
      {stats.isError && (
        <Notice title="Não consegui carregar seu desempenho" retry={() => void stats.refetch()}>
          Confira sua conexão.
        </Notice>
      )}
      {stats.data && <Report stats={stats.data} />}
    </div>
  )
}

function Report({ stats }: { stats: QuizStats }) {
  const regions = useQuery(regionsQuery)
  const regionName = (id: string) => regions.data?.find((r) => r.id === id)?.name ?? WHOLE_BODY.name
  if (stats.answered === 0) {
    return (
      <p className={css.empty}>
        Nenhuma questão respondida ainda. <Link to="/questoes">Comece uma prática rápida</Link>.
      </p>
    )
  }
  const max = Math.max(1, ...stats.evolution.map((p) => p.total))
  return (
    <>
      <section aria-labelledby="geral" className={css.block}>
        <h2 id="geral">Geral</h2>
        <dl className={css.counts}>
          <div>
            <dt>Respondidas</dt>
            <dd>{stats.answered}</dd>
          </div>
          <div>
            <dt>Acertos</dt>
            <dd>{percent(stats.correct, stats.answered)}</dd>
          </div>
          <div>
            <dt>Para refazer</dt>
            <dd>{stats.missed}</dd>
          </div>
        </dl>
      </section>

      <section aria-labelledby="por-regiao" className={css.block}>
        <h2 id="por-regiao">Por região</h2>
        <Table
          label="Tabela de acertos por região"
          head={['Região', 'Respondidas', 'Acertos']}
          rows={stats.regions.map((r) => [regionName(r.key), r.answered, score(r.correct, r.answered)])}
        />
      </section>

      <section aria-labelledby="por-tipo" className={css.block}>
        <h2 id="por-tipo">Por tipo de questão</h2>
        <Table
          label="Tabela de acertos por tipo"
          head={['Tipo', 'Respondidas', 'Acertos']}
          rows={stats.types.map((t) => [
            TYPE_LABELS[t.key as QuestionType] ?? t.key,
            t.answered,
            score(t.correct, t.answered),
          ])}
        />
      </section>

      {stats.evolution.length > 0 && (
        <section aria-labelledby="evolucao" className={css.forecast}>
          <h2 id="evolucao">Tentativas finalizadas, da mais antiga à mais recente</h2>
          <ul>
            {stats.evolution.map((p) => (
              <li key={p.id}>
                <span>{when(p.finishedAt)}</span>
                <span className={css.bar} aria-hidden="true">
                  <span style={{ inlineSize: `${(p.correct / max) * 100}%` }} />
                </span>
                <span>{score(p.correct, p.total)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="historico" className={css.block}>
        <h2 id="historico">Histórico</h2>
        <ul className={q.attempts}>
          {stats.attempts.map((a) => (
            <li key={a.id}>
              <span>
                <strong>{a.title}</strong> · {MODE_LABELS[a.mode]} · {when(a.startedAt)} ·{' '}
                {a.finishedAt ? score(a.correct ?? 0, a.total) : `em andamento, ${a.answered} de ${a.total}`}
              </span>
              <Link to="/questoes/tentativa/$attemptId" params={{ attemptId: a.id }}>
                {a.finishedAt ? 'Ver correção' : 'Continuar'}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

function Table({ label, head, rows }: { label: string; head: string[]; rows: ReactNode[][] }) {
  return (
    // biome-ignore lint/a11y/noNoninteractiveTabindex: área rolável precisa de foco pelo teclado (axe scrollable-region-focusable)
    <section className={css.tableWrap} aria-label={label} tabIndex={0}>
      <table className={css.table}>
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row[0])}>
              <th scope="row">{row[0]}</th>
              {row.slice(1).map((cell, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: colunas fixas
                <td key={i}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
