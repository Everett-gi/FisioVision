import { Link } from '../nav'
import css from './BodyFigure.module.css'

const REGIONS = ['membros-inferiores', 'tronco', 'membros-superiores', 'cabeca-e-pescoco']

/**
 * Onde a linha de chamada toca cada região: a altura, o ponto no lado dos músculos (o nome fica à direita) e o
 * ponto no lado dos ossos (o nome fica à esquerda). São frações do tamanho da figura.
 */
export const SPOTS: Record<string, { y: number; muscle: number; bone: number }> = {
  'cabeca-e-pescoco': { y: 0.07, muscle: 0.57, bone: 0.44 },
  tronco: { y: 0.255, muscle: 0.62, bone: 0.37 },
  'membros-superiores': { y: 0.44, muscle: 0.86, bone: 0.14 },
  'membros-inferiores': { y: 0.655, muscle: 0.62, bone: 0.37 },
}

/** O corpo em quatro recortes alinhados (gerados por scripts/render-corpo.mjs). Um fica, os outros recuam. */
export function BodyFigure({ highlighted, className = '' }: { highlighted?: string; className?: string }) {
  return (
    <div
      className={`${css.figure} ${className}`}
      data-highlighting={highlighted !== undefined}
      aria-hidden="true"
    >
      {REGIONS.map((region) => (
        <img
          key={region}
          src={`/corpo/${region}.webp`}
          alt=""
          width="504"
          height="1280"
          data-on={region === highlighted}
        />
      ))}
    </div>
  )
}

/** A figura sai dos modelos do laboratório: a licença pede o crédito junto. */
export const ModelCredit = () => (
  <p className={css.credit}>
    Modelos:{' '}
    <Link to="/acervo" hash="anatomed-modelos-3d">
      Anatomed, Z-Anatomy, BodyParts3D
    </Link>
    , CC BY-SA
  </p>
)
