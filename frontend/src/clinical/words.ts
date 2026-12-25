import type {
  CaseBody,
  CaseIntro,
  CaseStage,
  ChoiceRating,
  ChoiceTally,
  EvidenceLevel,
  ParameterKind,
  ProtocolExercise,
  ReviewSeal,
  RunStep,
} from '../api/client'

/** O selo fechado já diz quem conferiu. Com IA, diz também que nenhum profissional revisou (ADR-0017). */
export const sealLine = (method: ReviewSeal['method'], day: string, number: number) =>
  method === 'IA'
    ? `Conferido por inteligência artificial com as fontes em ${day}, versão ${number}. Nenhum profissional de saúde revisou.`
    : `Conferido com as fontes em ${day}, versão ${number}.`

export const STAGE_LABELS: Record<CaseStage, string> = {
  APRESENTACAO: 'Apresentação',
  ANAMNESE: 'Anamnese',
  EXAME: 'Exame',
  HIPOTESE: 'Hipótese',
  OBJETIVOS: 'Objetivos',
  CONDUTA: 'Conduta',
  REAVALIACAO: 'Reavaliação',
}

export const STAGES = Object.keys(STAGE_LABELS) as CaseStage[]

export const ORIGIN_LABELS: Record<CaseIntro['origin'], string> = {
  FICTICIO: 'Caso fictício',
  RELATO: 'Tirado de relato de caso publicado',
}

export const RATING_LABELS: Record<ChoiceRating, string> = {
  ADEQUADA: 'Adequada',
  PARCIAL: 'Parcialmente adequada',
  INADEQUADA: 'Inadequada',
}

export const RATINGS = Object.keys(RATING_LABELS) as ChoiceRating[]

/** A rubrica: o que cada avaliação quer dizer. Aparece para quem estuda e para quem escreve o caso. */
export const RATING_RUBRIC: Record<ChoiceRating, string> = {
  ADEQUADA: 'a fonte citada apoia esta escolha neste ponto do caso.',
  PARCIAL: 'faz sentido, mas é incompleta ou vem fora de hora, segundo a fonte citada.',
  INADEQUADA: 'a fonte citada não apoia esta escolha neste ponto do caso, ou a contraindica.',
}

export const PARAMETER_LABELS: Record<ParameterKind, string> = {
  POSICAO: 'Posição inicial',
  EXECUCAO: 'Execução',
  SERIES: 'Séries',
  REPETICOES: 'Repetições',
  DURACAO: 'Duração',
  FREQUENCIA: 'Frequência',
  DESCANSO: 'Descanso',
  CARGA: 'Carga',
  PROGRESSAO: 'Progressão',
  REGRESSAO: 'Regressão',
  EQUIPAMENTO: 'Equipamento',
  ERRO_COMUM: 'Erro comum',
}

export const PARAMETERS = Object.keys(PARAMETER_LABELS) as ParameterKind[]

export const EVIDENCE_LABELS: Record<EvidenceLevel, string> = {
  ALTA: 'Evidência alta',
  MODERADA: 'Evidência moderada',
  BAIXA: 'Evidência baixa',
  CONFLITANTE: 'Evidência conflitante',
  OPINIAO: 'Opinião de especialistas',
  LACUNA: 'Falta evidência, segundo a fonte',
  NAO_INFORMADA: 'A fonte não classifica a evidência',
}

export const EVIDENCES = Object.keys(EVIDENCE_LABELS) as EvidenceLevel[]

/** Só evidência alta ou moderada aparece sem alerta. A que a fonte não classifica também pede atenção. */
export const needsCaution = (level?: EvidenceLevel | null) => level !== 'ALTA' && level !== 'MODERADA'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`

/** As escolhas da pessoa em palavras: "2 adequadas, 1 inadequada". Sem nota nem porcentagem. */
export function tallyWords({ adequate, partial, inadequate }: ChoiceTally): string {
  const parts = [
    adequate && plural(adequate, 'adequada', 'adequadas'),
    partial && plural(partial, 'parcialmente adequada', 'parcialmente adequadas'),
    inadequate && plural(inadequate, 'inadequada', 'inadequadas'),
  ].filter(Boolean)
  return parts.length ? parts.join(', ') : 'nenhuma escolha ainda'
}

export const size = (steps: number, decisions: number) =>
  `${plural(steps, 'etapa', 'etapas')}, ${plural(decisions, 'decisão', 'decisões')}`

/** O que define a dose e não foi registrado. Dito na tela, para a falta não passar por "tanto faz". */
export function missingDose(exercise: ProtocolExercise): string[] {
  const has = (...kinds: ParameterKind[]) => exercise.parameters.some((p) => kinds.includes(p.kind))
  return [
    !has('SERIES') && 'séries',
    !has('REPETICOES', 'DURACAO') && 'repetições ou duração',
    !has('CARGA') && 'carga',
    !has('PROGRESSAO') && 'progressão',
  ].filter((x): x is string => Boolean(x))
}

export const byKind = (exercise: ProtocolExercise) =>
  [...exercise.parameters].sort((a, b) => PARAMETERS.indexOf(a.kind) - PARAMETERS.indexOf(b.kind))

/** O caso inteiro aberto, com toda avaliação à mostra: a prévia de quem escreve. */
export const openSteps = (body: CaseBody): RunStep[] =>
  body.steps.map((step, i) => ({
    id: step.id,
    position: i + 1,
    stage: step.stage,
    title: step.title || null,
    facts: step.facts,
    conceptIds: step.conceptIds,
    answeredAt: null,
    decision: step.decision && {
      question: step.decision.question,
      multiple: step.decision.multiple,
      options: step.decision.options.map((o) => ({ key: o.key, text: o.text })),
      chosen: [],
      feedback: step.decision.options.flatMap((o) =>
        o.rating
          ? [{ key: o.key, rating: o.rating, feedback: o.feedback, consequence: o.consequence, refs: o.refs }]
          : [],
      ),
    },
  }))
