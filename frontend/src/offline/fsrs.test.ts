import { describe, expect, it } from 'vitest'
import source from '../../../backend/src/test/resources/fsrs/vetores.json?raw'
import type { Rating } from '../api/client'
import { Fsrs, type Memory, NEW, rint } from './fsrs'

/** As mesmas revisões de referência que o servidor confere em `FsrsReferenceTest`. */
const battery = JSON.parse(source)
const RATINGS: Rating[] = ['ERREI', 'DIFICIL', 'BOM', 'FACIL']
const PHASES = ['', 'APRENDENDO', 'REVISAO', 'REAPRENDENDO']

const scheduler = (config: string, maximumInterval?: number, fuzz = false) => {
  const c = battery.configs[config]
  return new Fsrs({
    parameters: c.parameters,
    desiredRetention: c.desired_retention,
    learningStepsSeconds: c.learning_steps,
    relearningStepsSeconds: c.relearning_steps,
    maximumInterval: maximumInterval ?? c.maximum_interval,
    fuzz,
  })
}

describe('agendador no aparelho', () => {
  it('cada revisão sai igual à da referência', () => {
    let compared = 0
    for (const { config, steps } of battery.sequences) {
      const fsrs = scheduler(config)
      let memory: Memory = NEW
      for (const step of steps) {
        memory = fsrs.review(memory, RATINGS[step.rating - 1] as Rating, Date.parse(step.at), 0)
        expect(memory.phase).toBe(PHASES[step.state])
        expect(memory.step).toBe(step.step)
        expect(memory.due).toBe(Date.parse(step.due))
        expect(Math.abs((memory.stability ?? 0) / step.stability - 1)).toBeLessThan(1e-9)
        expect(memory.difficulty).toBeCloseTo(step.difficulty, 8)
        compared++
      }
    }
    expect(compared).toBeGreaterThan(3_000)
  })

  it('o espalhamento dos intervalos longos cai no mesmo dia que na referência', () => {
    for (const { days, draw, maximumInterval, fuzzed } of battery.fuzz) {
      const fsrs = scheduler('padrao', maximumInterval, true)
      // biome-ignore lint/complexity/useLiteralKeys: é interno, e só o teste olha.
      expect(fsrs['fuzzed'](days, draw)).toBe(fuzzed)
    }
  })

  it('arredonda o meio para o par', () => {
    expect([0.5, 1.5, 2.5, 3.5, 2.4, 2.6].map(rint)).toEqual([0, 2, 2, 4, 2, 3])
  })
})
