// FitSmarter Live: my numbers against theirs, row by row. Part of this AGPL fork.
import { t } from '../lib/i18n.js'
import { compareRows, scoreOf } from '../lib/compete-live.js'
import { initials } from './LiveFeed.jsx'
import Icon from '../components/Icon.jsx'

const LB = 0.45359237
export default function Duel({ S, me, them }) {
  const rows = compareRows(me, them), score = scoreOf(rows)
  const lb = S.unit === 'lb'
  const show = (r, v) => {
    if (r.kind === 'kg') return `${Math.round(lb ? v / LB : v).toLocaleString()} ${lb ? 'lb' : 'kg'}`
    if (r.kind === 'min') return v >= 60 ? t('{0}h {1}m', Math.floor(v / 60), Math.round(v % 60)) : t('{0} min', Math.round(v))
    if (r.kind === 'kcal') return t('{0} kcal', Math.round(v).toLocaleString())
    if (r.kind === 'weeks') return t('{0} wk', v)
    return String(v)
  }
  const them1 = them.name || t('the other person')
  const lead = score.me > score.them ? t('You lead') : score.them > score.me ? t('{0} leads', them1) : t('Tied')
  return <div className="fs-duel">
    <div className="card fs-duel-head">
      <div className="who me"><span className="av">{initials(me.name || t('You'))}</span><b>{t('You')}</b></div>
      <div className="score"><div className="n"><span>{score.me}</span><i>–</i><span>{score.them}</span></div><div className="lead">{lead}</div></div>
      <div className="who them"><span className="av">{initials(them1)}</span><b>{them1}</b></div>
    </div>
    <div className="card fs-duel-rows">
      {rows.map((r, i) => {
        const total = r.a + r.b || 1, pa = Math.round((r.a / total) * 100)
        return <div key={r.key} className={'fs-duel-row win-' + r.win} style={{ '--d': `${i * 280}ms`, '--pa': `${pa}%` }}>
          <div className="lbl">{t(r.label)}</div>
          <div className="vals"><b className="a">{r.win === 'me' && <Icon name="trophy" />}{show(r, r.a)}</b><b className="b">{show(r, r.b)}{r.win === 'them' && <Icon name="trophy" />}</b></div>
          <div className="bar"><span className="a" /><span className="b" /></div>
        </div>
      })}
      {!rows.length && <p className="fs-muted">{t('No training to compare yet.')}</p>}
    </div>
  </div>
}
