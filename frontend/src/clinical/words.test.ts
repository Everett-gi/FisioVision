import { describe, expect, it } from 'vitest'
import type { CaseBody, ProtocolExercise } from '../api/client'
import { byKind, EVIDENCES, missingDose, needsCaution, openSteps, sealLine, size, tallyWords } from './words'

const exercise = (...kinds: ProtocolExercise['parameters'][number]['kind'][]): ProtocolExercise => ({
  id: 'exercicio-1',
  name: 'exercício de teste',
  parameters: kinds.map((kind) => ({ kind, text: kind, refs: [] })),
  evidence: { level: 'BAIXA', refs: [] },
  conceptIds: [],
})

describe('palavras da prática clínica', () => {
  it('conta as escolhas em palavras, sem nota', () => {
    expect(tallyWords({ adequate: 2, partial: 0, inadequate: 1 })).toBe('2 adequadas, 1 inadequada')
    expect(tallyWords({ adequate: 0, partial: 1, inadequate: 0 })).toBe('1 parcialmente adequada')
    expect(tallyWords({ adequate: 0, partial: 0, inadequate: 0 })).toBe('nenhuma escolha ainda')
    expect(size(1, 2)).toBe('1 etapa, 2 decisões')
  })

  it('o selo diz quando foi a IA que conferiu, e que nenhum profissional revisou', () => {
    const ai = sealLine('IA', '25 de dezembro de 2026', 1)
    expect(ai).toContain('por inteligência artificial')
    expect(ai).toContain('Nenhum profissional de saúde revisou')
    expect(sealLine('PESSOA', '25 de dezembro de 2026', 2)).toBe(
      'Conferido com as fontes em 25 de dezembro de 2026, versão 2.',
    )
  })

  it('só evidência alta ou moderada fica sem alerta', () => {
    expect(EVIDENCES.filter((level) => !needsCaution(level))).toEqual(['ALTA', 'MODERADA'])
    expect(needsCaution(null)).toBe(true)
  })

  it('diz o que falta na dose, e duração vale por repetição', () => {
    expect(missingDose(exercise('POSICAO'))).toEqual([
      'séries',
      'repetições ou duração',
      'carga',
      'progressão',
    ])
    expect(missingDose(exercise('SERIES', 'DURACAO', 'CARGA', 'PROGRESSAO'))).toEqual([])
  })

  it('põe os parâmetros sempre na mesma ordem, com progressão e regressão juntas', () => {
    const sorted = byKind(exercise('REGRESSAO', 'CARGA', 'POSICAO', 'PROGRESSAO')).map((p) => p.kind)
    expect(sorted).toEqual(['POSICAO', 'CARGA', 'PROGRESSAO', 'REGRESSAO'])
  })

  it('a prévia abre todas as etapas e pula opção ainda sem avaliação', () => {
    const body: CaseBody = {
      origin: 'FICTICIO',
      originRefs: [],
      closing: [],
      steps: [
        {
          id: 'etapa-1',
          stage: 'EXAME',
          title: '',
          facts: [],
          conceptIds: [],
          decision: {
            question: 'qual?',
            multiple: false,
            options: [
              { key: 'o1', text: 'A', rating: 'ADEQUADA', feedback: 'sim', refs: [] },
              { key: 'o2', text: 'B', feedback: '', refs: [] },
            ],
          },
        },
      ],
    }
    const [step] = openSteps(body)
    expect(step?.title).toBeNull()
    expect(step?.decision?.options).toHaveLength(2)
    expect(step?.decision?.feedback.map((f) => f.key)).toEqual(['o1'])
  })
})
