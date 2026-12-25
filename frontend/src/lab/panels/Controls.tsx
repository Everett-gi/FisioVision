import type { Concept } from '../../api/client'
import type { CutAxis, Extra } from '../store'
import { useLab, useLabPrefs } from '../store'
import { AREAS, type AreaId, PRESETS, SYSTEMS, VIEWS, type ViewId } from '../systems'
import css from './Panels.module.css'
import { Check, Pill, Section, Swatch, Tool } from './parts'

const EXTRAS: { id: Extra; name: string; hint: string }[] = [
  { id: 'envoltorios', name: 'Fáscias, bolsas e bainhas', hint: 'cobrem os músculos' },
  {
    id: 'fixacoes',
    name: 'Fixações dos músculos',
    hint: 'pintadas no osso: origem em verde, inserção em roxo',
  },
  { id: 'sangue', name: 'Fluxo de sangue', hint: 'artérias em vermelho, veias em azul' },
  { id: 'impulsos', name: 'Impulsos nervosos', hint: 'motor em vermelho, sensitivo em azul' },
  { id: 'segmentos', name: 'Segmentos broncopulmonares', hint: 'pulmões coloridos por segmento' },
  { id: 'pulmoes', name: 'Pulmões por dentro', hint: 'brônquios, bronquíolos, artérias e veias' },
]
const AXES: [CutAxis, string][] = [
  ['sagital', 'Sagital'],
  ['coronal', 'Coronal'],
  ['transversal', 'Transversal'],
]
const QUALITIES = [
  ['automatica', 'Automática'],
  ['leve', 'Leve'],
  ['detalhada', 'Detalhada'],
  ['alta', 'Alta'],
] as const

interface ControlsProps {
  /** Usando a versão leve agora, por escolha ou porque o aparelho pede. */
  light: boolean
  /** Estruturas que o corte atravessa, por sistema. */
  crossed: { name: string; color: string; concepts: Concept[] }[]
  nameOf: (concept: Concept) => string
  onView: (view: ViewId) => void
  onPhoto: () => void
}

/** Painel da esquerda: o que aparece no palco e como. */
export function Controls({ light, crossed, nameOf, onView, onPhoto }: ControlsProps) {
  const lab = useLab()
  const prefs = useLabPrefs()
  const total = crossed.reduce((sum, group) => sum + group.concepts.length, 0)
  const area = lab.areas.length === 1 ? lab.areas[0] : lab.areas.length ? 'varias' : ''

  return (
    <>
      <Section title="Camadas">
        <div className={css.pills}>
          {PRESETS.map((preset) => (
            <Pill key={preset.id} onClick={() => lab.applyPreset(preset.id)}>
              {preset.name}
            </Pill>
          ))}
        </div>
      </Section>

      <Section title="Sistemas">
        <fieldset className={css.body}>
          <legend>Corpo</legend>
          <Pill pressed={lab.body === 'masculino'} onClick={() => lab.setBody('masculino')}>
            Masculino
          </Pill>
          <Pill pressed={lab.body === 'feminino'} onClick={() => lab.setBody('feminino')}>
            Feminino
          </Pill>
        </fieldset>
        <ul className={css.systems}>
          {SYSTEMS.map(({ id, name, color }) => {
            const opacity = lab.shown[id] ?? 0
            return (
              <li key={id}>
                <label>
                  <input type="checkbox" checked={opacity > 0} onChange={() => lab.toggleSystem(id)} />
                  <Swatch color={color} />
                  <span>{name}</span>
                </label>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={Math.round(opacity * 100)}
                  aria-label={`Opacidade do sistema ${name}`}
                  aria-valuetext={`${Math.round(opacity * 100)} por cento`}
                  onChange={(event) => lab.setOpacity(id, Number(event.target.value) / 100)}
                />
              </li>
            )
          })}
        </ul>
        <div className={css.checks}>
          {EXTRAS.map(({ id, name, hint }) => (
            <Check
              key={id}
              checked={Boolean(lab.extras[id])}
              onChange={() => lab.toggleExtra(id)}
              hint={hint}
            >
              {name}
            </Check>
          ))}
        </div>
      </Section>

      <Section title="Estudo por região">
        <select
          aria-label="Região do corpo"
          className={css.select}
          value={area}
          onChange={(event) => lab.setAreas(event.target.value ? [event.target.value as AreaId] : [])}
        >
          <option value="">Corpo inteiro</option>
          {area === 'varias' && (
            <option value="varias" disabled>
              {lab.areas.map((id) => AREAS.find((a) => a.id === id)?.name).join(' e ')}
            </option>
          )}
          {AREAS.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </Section>

      <Section title="Vistas">
        <div className={css.grid3}>
          {VIEWS.map(({ id, name }) => (
            <Tool key={id} onClick={() => onView(id)}>
              {name}
            </Tool>
          ))}
        </div>
      </Section>

      <Section title="Ferramentas">
        <div className={css.grid2}>
          <Tool
            pressed={lab.xray}
            onClick={() => lab.toggle('xray')}
            title="Deixa tudo transparente, menos a escolhida (X)"
          >
            Raio X
          </Tool>
          <Tool
            pressed={lab.isolated}
            disabled={!lab.selected}
            onClick={() => lab.toggle('isolated')}
            title="Mostra só a estrutura escolhida (I)"
          >
            Isolar
          </Tool>
          <Tool
            pressed={lab.names}
            onClick={() => lab.toggle('names')}
            title="Nomes na estrutura apontada e ao lado dos pontos"
          >
            Rótulos
          </Tool>
          <Tool
            pressed={lab.marks}
            onClick={() => lab.toggle('marks')}
            title="Pontos no osso escolhido e nas fixações do músculo escolhido"
          >
            Acidentes
          </Tool>
          <Tool
            disabled={!lab.hidden.size && !lab.isolated}
            onClick={lab.showAll}
            title="Traz de volta o que foi escondido (0)"
          >
            Mostrar tudo{lab.hidden.size > 0 && ` (${lab.hidden.size})`}
          </Tool>
          <Tool onClick={onPhoto}>Salvar imagem</Tool>
          <Tool onClick={lab.reset}>Reiniciar</Tool>
        </div>
        <label className={css.slider}>
          <span>Vista explodida</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(lab.explode * 100)}
            aria-valuetext={`peças ${Math.round(lab.explode * 100)} por cento afastadas`}
            onChange={(event) => lab.setExplode(Number(event.target.value) / 100)}
          />
        </label>
      </Section>

      <Section title="Plano de corte" open={false}>
        <Check checked={lab.cut.on} onChange={() => lab.changeCut({ on: !lab.cut.on })}>
          Ativar corte
        </Check>
        <div className={css.pills}>
          {AXES.map(([axis, name]) => (
            <Pill
              key={axis}
              pressed={lab.cut.on && lab.cut.axis === axis}
              onClick={() => lab.changeCut({ axis })}
            >
              {name}
            </Pill>
          ))}
        </div>
        <input
          type="range"
          className={css.wide}
          min={-100}
          max={100}
          value={Math.round(lab.cut.position * 100)}
          aria-label="Posição do plano de corte"
          onChange={(event) => lab.changeCut({ position: Number(event.target.value) / 100 })}
        />
        <Check checked={lab.cut.filled} onChange={() => lab.changeCut({ filled: !lab.cut.filled })}>
          Preencher a face cortada
        </Check>
        <Check
          checked={lab.cut.slice}
          onChange={() => lab.changeCut({ slice: !lab.cut.slice })}
          hint="como na tomografia"
        >
          Fatia
        </Check>
        <Tool onClick={() => lab.changeCut({ flipped: !lab.cut.flipped })} disabled={lab.cut.slice}>
          Mostrar o outro lado
        </Tool>
        {lab.cut.on && (
          <div className={css.crossed}>
            <p role="status">{total === 1 ? '1 estrutura neste corte' : `${total} estruturas neste corte`}</p>
            {crossed.map((group) => (
              <details key={group.name}>
                <summary>
                  <Swatch color={group.color} /> {group.name} ({group.concepts.length})
                </summary>
                <ul>
                  {group.concepts.map((concept) => (
                    <li key={concept.id}>
                      <button type="button" onClick={() => lab.select(concept.id)}>
                        {nameOf(concept)}
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        )}
      </Section>

      <Section title="Qualidade dos modelos" open={false}>
        <Check
          checked={prefs.realistic}
          onChange={prefs.toggleRealistic}
          hint="relevo do osso, fibra do músculo e sombra de contato"
        >
          Aparência realista
        </Check>
        <div className={css.pills}>
          {QUALITIES.map(([id, name]) => (
            <Pill key={id} pressed={prefs.quality === id} onClick={() => prefs.setQuality(id)}>
              {name}
            </Pill>
          ))}
        </div>
        <p className={css.note}>
          Usando a versão {light ? 'leve' : 'detalhada'}. A leve tem cerca de um terço dos polígonos, baixa
          mais rápido e roda melhor no celular. A alta usa o modelo detalhado com mais nitidez e sombra.
        </p>
      </Section>

      <Section title="Atalhos" open={false}>
        <p className={`${css.note} com-mouse`}>
          Arraste para girar, use a roda para aproximar e o botão direito para mover. Duplo clique gira em
          torno da estrutura escolhida.
        </p>
        <p className={`${css.note} com-dedo`}>
          Arraste com um dedo para girar. Com dois dedos, aproxime, afaste ou mova. Toque numa estrutura para
          abrir a ficha dela.
        </p>
        <dl className={`${css.keys} com-mouse`}>
          {[
            ['← →', 'giram'],
            ['↑ ↓', 'inclinam (com Shift, 45°)'],
            ['+ −', 'aproximam e afastam'],
            ['/', 'busca'],
            ['Esc', 'limpa a escolha'],
            ['F', 'enquadra'],
            ['H', 'esconde'],
            ['I', 'isola'],
            ['X', 'raio X'],
            ['0', 'mostra tudo'],
            ['[ ]', 'recolhem cada painel'],
            ['M', 'recolhe os dois'],
          ].map(([key, action]) => (
            <div key={key}>
              <dt>
                <kbd>{key}</kbd>
              </dt>
              <dd>{action}</dd>
            </div>
          ))}
        </dl>
      </Section>
    </>
  )
}
