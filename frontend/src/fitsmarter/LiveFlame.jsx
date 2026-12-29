// FitSmarter: the streak's flame, burning all the time: three layers whose tongues move on their
// own, a glow and sparks on the big one. Still with reduced motion. Part of this AGPL fork.
import { useId } from 'react'
import { reducedMotion } from '../lib/use-swipe-row.js'

// One outline with a left tongue (a, b), the main tip (c, d) and a right tongue (e, f), so every
// frame has the same curves and one runs into the next.
const n = v => Math.round(v * 100) / 100
const shape = ([a, b, c, d, e, f]) => `M12 22.4C6.8 22.4 3.9 19.2 3.9 15.4C3.9 12.2 5.5 10.5 ${n(6.3 + a)} ${n(7.4 + b)}C${n(7.2 + a)} ${n(9.2 + b)} 7.9 10.7 8.9 11C8.6 7.6 ${n(10.2 + c / 2)} ${n(4.4 + d)} ${n(12.4 + c)} ${n(1.4 + d)}C${n(12.8 + c * 0.6)} ${n(4.6 + d)} 14.6 6.4 15.8 8.8C16.3 8 ${n(16.7 + e)} ${n(7.2 + f)} ${n(16.9 + e)} ${n(5.9 + f)}C18.9 8.8 20.1 11.8 20.1 15C20.1 19.4 17.2 22.4 12 22.4Z`
const FRAMES = [[0, 0, 0, 0, 0, 0], [-0.5, 1.7, 1.3, 0.9, 0.5, -1.5], [0.5, -1.4, -1.1, -0.7, -0.4, 1.5], [-0.2, 0.7, -1.7, 0.7, 0.7, -0.7], [0.3, 1.9, 0.9, -0.9, 0.2, 1.1]].map(shape)
const values = from => [...FRAMES.slice(from), ...FRAMES.slice(0, from), FRAMES[from]].join(';')
const LAYERS = [{ k: 1, from: 0, dur: '1.5s' }, { k: 0.72, from: 2, dur: '1.15s' }, { k: 0.42, from: 4, dur: '0.9s' }]
const SPARKS = [[18, 0, 2.1], [34, 0.7, 2.6], [47, 1.3, 1.9], [58, 0.35, 2.4], [70, 1.7, 2.2], [82, 1, 2.8], [27, 1.9, 2.5], [64, 2.3, 2]]

export default function LiveFlame({ lit = true, big = false, className = '', style }) {
  const id = 'lf' + useId().replace(/[^a-zA-Z0-9]/g, ''), moving = lit && !reducedMotion()
  const flame = <svg className={'flame fs-flame' + (lit ? ' lit' : ' out') + (big ? '' : className ? ' ' + className : '')} style={big ? undefined : style} viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true" focusable="false">
    <defs>{LAYERS.map((l, i) => <linearGradient key={i} id={id + i} x1="0" y1="1" x2="0" y2="0"><stop offset="0" className={`ff-${i}a`} /><stop offset="1" className={`ff-${i}b`} /></linearGradient>)}</defs>
    {LAYERS.map((l, i) => <g key={i} transform={`translate(${n(12 * (1 - l.k))} ${n(22 * (1 - l.k))}) scale(${l.k})`}>
      <path d={FRAMES[l.from]} fill={`url(#${id}${i})`}>
        {moving && <animate attributeName="d" dur={l.dur} repeatCount="indefinite" calcMode="spline" keyTimes="0;.2;.4;.6;.8;1" keySplines={Array(5).fill('.4 0 .6 1').join(';')} values={values(l.from)} />}
      </path></g>)}
  </svg>
  if (!big) return flame
  return <span className={'fs-bigflame' + (lit ? ' lit' : '') + (className ? ' ' + className : '')} style={style} aria-hidden="true">
    <i className="glow" />{flame}
    {moving && SPARKS.map(([x, wait, dur], i) => <i key={i} className="spark" style={{ left: x + '%', animationDelay: -wait + 's', animationDuration: dur + 's', '--sway': (i % 2 ? 1 : -1) * (6 + i) + 'px' }} />)}
  </span>
}
