// FitSmarter: "Did you really do 80 reps?" Asked before a set is ticked when a number does not fit
// (jump-check.js unusualValue), in place of FitSmarter's own typo question. The set lights up amber
// behind the sheet. "Edit set" leaves it unticked with the number selected; "Dismiss" ticks it.
import { useEffect } from 'react'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from '../components/Icon.jsx'
import { exerciseOf } from '../lib/exercises.js'
import { exerciseNameFor, exerciseNameClass } from '../lib/i18n-core.js'
import { isWarmupRow } from '../lib/workout-model.js'
import { fmtNum } from '../lib/format.js'
import { t } from '../lib/i18n.js'
import { profileOf } from './tiers.js'
import { unusualValue } from './jump-check.js'
import { weightRule } from './weight-rule.js'

const r2 = v => Math.round(v * 100) / 100
const asked = new Set()   // a number you already said is right is not asked about again this session

/** The question's words around its number: { before, value, after }, the weight as it is typed. */
export function question(odd, rule, unit) {
  if (odd.f === 'r') return { before: t('Did you really do'), value: fmtNum(odd.typed), after: t('reps?') }
  const side = rule.kind === 'side'
  return { before: t('Did you really lift'), value: `${fmtNum(side ? r2((odd.typed - rule.base) / 2) : r2(odd.typed))} ${unit}`, after: side ? t('per side?') : '?' }
}

const rowOf = (idx, i, side) => {
  const scope = document.querySelector(`[data-exidx="${idx}"]`) || document
  const row = scope.querySelectorAll('.setrow:not(.side), .setrow-side')[i]
  return (side && row?.querySelectorAll('.setrow.side')[side === 'R' ? 1 : 0]) || row
}
// The odd field: scrolled to, focused and selected, ready to retype.
function edit(row, f) {
  const inputs = row?.querySelectorAll('input') || []
  const input = f === 'r' ? inputs[1] || inputs[0] : inputs[0]
  row?.scrollIntoView?.({ block: 'center', behavior: 'smooth' })
  if (input) setTimeout(() => { input.focus(); input.select?.() }, 350)
}

function OddSheet({ odd, rule, unit, row, where, close, onRight }) {
  useEffect(() => {
    row?.classList.add('fs-odd')
    return () => row?.classList.remove('fs-odd')
  }, [])
  const q = question(odd, rule, unit)
  return <div className="fs-sheet fs-oddsheet">
    <Icon name="warning" className="fs-odd-icon" />
    <h2>{odd.f === 'r' ? t('Unusual reps') : t('Unusual weight')}</h2>
    <p className="fs-odd-where">{where}</p>
    <hr />
    <p className="fs-odd-q">{q.before} <b>{q.value}</b>{q.after === '?' ? '?' : <> {q.after}</>}</p>
    <button className="btn fs-full fs-primary" onClick={() => { close(); edit(row, odd.f) }}>{t('Edit set')}</button>
    <button className="btn fs-full" onClick={() => { close(); onRight?.() }}>{t('Dismiss')}</button>
  </div>
}

/** Before a set is ticked: true when it asked ("Dismiss" then runs `onRight`), false to go on. */
export function askUnusual(idx, i, side, { odd, bests }, onRight) {
  const S = useStore.getState().S
  const entry = S.active?.entries?.[idx], set = entry?.sets?.[i], row = side ? set?.sides?.[side] : set
  if (!row) return false
  const key = `${S.active.start || ''}:${entry.id}:${row.w}:${row.r}`
  if (asked.has(key)) return false
  let height = 0
  try { height = Number(localStorage.getItem('fs_height')) || 0 } catch { /* private mode */ }
  const found = unusualValue(S, entry, row, profileOf(S, { height }), { odd, bests })
  if (!found) return false
  const ex = exerciseOf(entry.id), warm = isWarmupRow(set)
  const n = entry.sets.slice(0, i + 1).filter(x => isWarmupRow(x) === warm).length
  const where = <>{warm ? t('Warm-up') : t('Set {0}', n)} · <span className={ex ? exerciseNameClass(ex) : undefined}>{ex ? exerciseNameFor(ex) : entry.id}</span></>
  useUI.getState().openSheet(close => <OddSheet odd={found} rule={weightRule(S, { id: entry.id })} unit={S.unit === 'lb' ? 'lb' : 'kg'}
    row={rowOf(idx, i, side)} where={where} close={close} onRight={() => { asked.add(key); onRight?.() }} />)
  return true
}
