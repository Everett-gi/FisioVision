import css from './BodyFigure.module.css'

const REGIONS = ['membros-inferiores', 'tronco', 'membros-superiores', 'cabeca-e-pescoco']

/** Esqueleto em quatro recortes alinhados (gerados por scripts/render-corpo.mjs). Um acende, os outros recuam. */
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
          width="427"
          height="1080"
          data-on={region === highlighted}
        />
      ))}
    </div>
  )
}
