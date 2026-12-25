import { useMutation, useQuery } from '@tanstack/react-query'
import { BookCheck, Box, ShieldCheck, TriangleAlert } from 'lucide-react'
import {
  api,
  type CitedText,
  type ClinicalExtras,
  catalogQuery,
  type Evidence,
  type QuestionRef,
  type ReviewSeal,
  unwrap,
} from '../api/client'
import { Link, useNavigate } from '../nav'
import { FormError, formCss } from '../ui/forms'
import { Citation, ConceptName, Place } from '../ui/parts'
import { useSourcesShown } from '../ui/sources'
import css from './Clinical.module.css'
import { EVIDENCE_LABELS, needsCaution, sealLine } from './words'

/** Aviso fixo de todo caso e protocolo. O texto vem do servidor, e não há botão para fechar. */
export function EducationalNotice({ text }: { text: string }) {
  return (
    <p className={css.educational} role="note" aria-label="Aviso educacional">
      <TriangleAlert size={20} aria-hidden="true" />
      <span>{text}</span>
    </p>
  )
}

export function Refs({ refs }: { refs: QuestionRef[] }) {
  const shown = useSourcesShown()
  if (!shown || refs.length === 0) return null
  return (
    <span className={css.refs}>
      {refs.map((r) => (
        <Citation
          key={`${r.sourceId}-${r.pageStart}-${r.pageEnd}`}
          sourceId={r.sourceId}
          page={r.pageStart}
          end={r.pageEnd}
        />
      ))}
    </span>
  )
}

export function CitedList({ items }: { items: CitedText[] }) {
  return (
    <ul className={css.cited}>
      {items.map((item, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa da versão
        <li key={i}>
          {item.text} <Refs refs={item.refs} />
        </li>
      ))}
    </ul>
  )
}

/** Força da evidência em texto, com o grau da fonte. A que pede atenção ganha destaque, sem depender da cor. */
export function EvidenceNote({ evidence }: { evidence: Evidence }) {
  if (!evidence.level) return null
  const caution = needsCaution(evidence.level)
  return (
    <p className={css.evidence} data-caution={caution}>
      {caution && <TriangleAlert size={16} aria-hidden="true" />}
      <span>
        <strong>{EVIDENCE_LABELS[evidence.level]}</strong>
        {evidence.grade && ` (${evidence.grade})`}
        {evidence.note && `. ${evidence.note}`} <Refs refs={evidence.refs} />
      </span>
    </p>
  )
}

/** A revisão registrada: quem fez (pessoa ou IA), quando foi e as páginas. Sem ela nada chega a esta tela. */
export function ReviewSealView({ review, number }: { review: ReviewSeal; number: number }) {
  const day = new Date(review.reviewedAt).toLocaleDateString('pt-BR', { dateStyle: 'long' })
  const ai = review.method === 'IA'
  return (
    <details className={css.seal}>
      <summary>
        {ai ? <BookCheck size={18} aria-hidden="true" /> : <ShieldCheck size={18} aria-hidden="true" />}
        <span>{sealLine(review.method, day, number)}</span>
      </summary>
      <p>
        {ai
          ? `A inteligência artificial comparou cada afirmação com estas páginas em ${day}, versão ${number}. Ela pode errar: na dúvida, abra a fonte.`
          : 'O responsável pelo app abriu e conferiu estas páginas antes de publicar:'}
      </p>
      <ul>
        {review.sources.map((s) => (
          <li key={`${s.sourceId}-${s.pageStart}-${s.pageEnd}`}>
            <Link to="/acervo" hash={s.sourceId}>
              {s.title}, <Place sourceId={s.sourceId} page={s.pageStart} end={s.pageEnd} />
            </Link>
          </li>
        ))}
      </ul>
    </details>
  )
}

/** Estruturas da etapa ou do exercício. O laboratório abre com a ficha ao lado, quando ela está publicada. */
export function Structures({ ids, extras }: { ids: string[]; extras?: ClinicalExtras }) {
  // Na prévia do dono não há vínculos resolvidos pelo servidor: o nome vem do catálogo.
  const catalog = useQuery({ ...catalogQuery, enabled: !extras && ids.length > 0 })
  if (ids.length === 0) return null
  return (
    <ul className={css.structures} aria-label="Estruturas">
      {ids.map((id) => {
        const known = extras?.structures.find((s) => s.conceptId === id)
        const concept = catalog.data?.concepts.find((c) => c.id === id)
        return (
          <li key={id}>
            <Link to="/laboratorio" search={{ estrutura: id }}>
              <Box size={16} aria-hidden="true" />
              <span>
                {known ? (
                  <span lang={known.name.lang}>{known.name.text}</span>
                ) : concept ? (
                  <ConceptName concept={concept} />
                ) : (
                  id
                )}
                {known?.ficha ? ': ver em 3D e ler a ficha' : ': ver em 3D'}
              </span>
            </Link>
          </li>
        )
      })}
    </ul>
  )
}

/** O que completa o estudo e já existe no app: questões, mapas, casos e protocolos ligados pelo dono. */
export function Related({ extras }: { extras: ClinicalExtras }) {
  const navigate = useNavigate()
  const practice = useMutation({
    mutationFn: async () =>
      unwrap(
        await api.POST('/api/v1/quiz/attempts', {
          body: {
            id: crypto.randomUUID(),
            mode: 'ESTUDO',
            questionIds: extras.questionIds,
            count: extras.questionIds.length,
          },
        }),
      ),
    onSuccess: (attempt) =>
      navigate({ to: '/questoes/tentativa/:attemptId', params: { attemptId: attempt.id } }),
  })
  const { questionIds, diagrams, cases, protocols } = extras
  if (questionIds.length + diagrams.length + cases.length + protocols.length === 0) return null
  return (
    <section aria-labelledby="continuar" className={css.block}>
      <h2 id="continuar">Continuar o estudo</h2>
      <ul className={css.related}>
        {cases.map((c) => (
          <li key={c.id}>
            Caso:{' '}
            <Link to="/casos/:caseId" params={{ caseId: c.id }}>
              {c.title}
            </Link>
          </li>
        ))}
        {protocols.map((p) => (
          <li key={p.id}>
            Protocolo:{' '}
            <Link to="/protocolos/:protocolId" params={{ protocolId: p.id }}>
              {p.title}
            </Link>
          </li>
        ))}
        {diagrams.map((d) => (
          <li key={d.id}>
            Mapa:{' '}
            <Link to="/mapas/:diagramId" params={{ diagramId: d.id }}>
              {d.title}
            </Link>
          </li>
        ))}
      </ul>
      {questionIds.length > 0 && (
        <button
          type="button"
          className={formCss.secondary}
          onClick={() => practice.mutate()}
          disabled={practice.isPending}
        >
          {questionIds.length === 1
            ? 'Praticar a questão ligada'
            : `Praticar as ${questionIds.length} questões ligadas`}
        </button>
      )}
      <FormError message={practice.error instanceof Error ? practice.error.message : undefined} />
    </section>
  )
}
