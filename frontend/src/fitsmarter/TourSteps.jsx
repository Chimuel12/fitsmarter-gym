// FitSmarter: what its own tour says (lib/tour.js FS_STEPS) and the stops that are a screen of
// their own, where something can be made, connected or given on the spot. Loaded with the tour's chunk only.
// Part of this AGPL fork.
import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { t, exerciseNameFor } from '../lib/i18n.js'
import { EXIDX } from '../lib/exercises.js'
import { todayISO } from '../lib/format.js'
import { readAbout, saveAbout } from '../lib/about-you.js'
import { sexOf } from '../lib/strength-level.js'
import { FIRST_KINDS, addFirstWorkout, firstWorkout } from '../lib/first-workout.js'
import { shareCardModel } from '../lib/share-card.js'
import { W, H, drawCard } from './share-cards.js'
import Icon from '../components/Icon.jsx'
import { importFromApp } from '../sheets.jsx'
import TipsSection from '../components/TipsSection.jsx'
import { Button, Segmented } from '../components/ui.jsx'
import { AiList } from './AiConnect.jsx'
import { HealthButton, healthName, useHealthLink } from './HealthLink.jsx'
import { TILE, markSvg } from './mark.js'

// Literal t() calls, so check-source-strings sees every one.
export const FS_COPY = {
  'fs-about': () => [t('About you'), t('So your levels and your body fit you. Leave blank whatever you prefer not to say.')],
  'fs-first': () => [t('Create your first workout'), t('Pick one and untick what you don’t want. It goes on today, and you can change it anytime.')],
  'fs-week': () => [t('Start here'), t('Slide through your next workouts and tap Start.')],
  'fs-streak': () => [t('Your streak'), t('Train at least once a week and the fire keeps burning.')],
  'fs-share': () => [t('Share your workouts'), t('After a workout, FitSmarter makes a picture for Instagram, WhatsApp or X. Nothing is shared until you tap.')],
  'fs-routines': () => [t('Your routines'), t('Make one, or take a ready-made plan from Explore. Then tap Start and log your sets.')],
  'fs-body': () => [t('Your body'), t('Muscles light up as you train them.')],
  'fs-compete': () => [t('Live'), t('Hold two phones together and see each other’s workouts for a day.')],
  'fs-health': () => [t('Connect Google Health'), t('Your workouts, weight, heart rate and sleep in one place.')],
  'fs-ai': () => [t('Train with your AI'), t('Say “I did 3 sets of bench at 60 kg” and it is saved here.')],
  'fs-settings': () => [t('Everything else is in Settings'), t('Your cloud, calendar, AI, units and timers. This tour is there too, under About & updates.')],
  'fs-support': () => [t('Support FitSmarter'), t('A tip helps keep FitSmarter going. It unlocks nothing, and you can give one whenever you like.')],
}

// Nothing is saved before Save; Next goes on without it. What is known already is not asked again
// as a blank: Save only writes the fields with something in them.
function AboutStep({ next }) {
  const [title, body] = FS_COPY['fs-about']()
  const S = useStore(s => s.S)
  const setUnit = useStore(s => s.setUnit)
  const [f, setF] = useState(() => ({ sex: sexOf(S) || '' }))
  const [bad, setBad] = useState([])
  const lb = S.unit === 'lb'
  // The keyboard scrolls the page under this screen to reach a field; put it back for the next stop.
  useEffect(() => () => { document.activeElement?.blur?.(); window.scrollTo(0, 0) }, [])
  // Only where no weight is saved yet, so there is nothing to convert.
  const canSwitch = !S.workouts.length && !S.routines.length && !S.bodyweight.length
  const put = (k, v) => { setF(o => ({ ...o, [k]: v })); setBad([]) }
  const blank = !['age', 'weight', 'sex', ...(lb ? ['ft', 'inch'] : ['cm'])].some(k => f[k])
  const save = () => {
    const r = readAbout(f, S.unit)
    if (r.bad.length) { setBad(r.bad); return }
    useStore.getState().update(s => { saveAbout(s, r.ok) })
    next()
  }
  const field = (k, label, unit, of = k, max = 3) => <span className="tour-num">
    <input className="input" type="text" inputMode={k === 'weight' ? 'decimal' : 'numeric'} maxLength={max} autoComplete="off" value={f[k] || ''} onChange={e => put(k, e.target.value)}
      aria-label={unit ? `${label} (${unit})` : label} aria-invalid={bad.includes(of) ? 'true' : undefined} />{unit && <i>{unit}</i>}
  </span>
  return <>
    <h2 id="tour-t">{title}</h2>
    <p id="tour-b">{body}</p>
    <div className="tour-about">
      {canSwitch && <Segmented options={[{ value: 'kg', label: 'kg · cm' }, { value: 'lb', label: 'lb · ft' }]} value={S.unit} onChange={v => { if (v !== S.unit) { setUnit(v); setF(o => ({ sex: o.sex, age: o.age })); setBad([]) } }} />}
      <span className="tour-lbl" id="tour-sex">{t('Sex')}</span>
      <Segmented ariaLabelledby="tour-sex" options={[{ value: '', label: t('Not set') }, { value: 'female', label: t('Female') }, { value: 'male', label: t('Male') }]} value={f.sex} onChange={v => put('sex', v)} />
      <div className="tour-row"><span>{t('Age')}</span>{field('age', t('Age'))}</div>
      <div className="tour-row"><span>{t('Body weight')}</span>{field('weight', t('Body weight'), S.unit, 'weight', 5)}</div>
      <div className="tour-row"><span>{t('Height')}</span>{lb ? <>{field('ft', t('Height'), 'ft', 'height', 1)}{field('inch', t('Height'), 'in', 'height', 4)}</> : field('cm', t('Height'), 'cm', 'height', 5)}</div>
      <p className="tour-bad" role="alert">{bad.length > 0 && t('Check the numbers in red.')}</p>
    </div>
    <Button variant="primary" className="tour-big" disabled={blank} onClick={save}>{t('Save')}</Button>
  </>
}

const KIND = { full: () => t('Full Body'), push: () => t('Push'), legs: () => t('Legs'), home: () => t('No equipment') }
const nameOf = e => (EXIDX[e.id] ? exerciseNameFor(EXIDX[e.id]) : e.id)

// Nothing is saved before Create workout; Next goes on without one.
function FirstStep({ next }) {
  const [title, body] = FS_COPY['fs-first']()
  const [kind, setKind] = useState('full')
  const [off, setOff] = useState([])
  const routine = useMemo(() => firstWorkout(kind), [kind])
  const made = useRef(false)
  // Someone from another app brings the history along here. With routines in it there is nothing to make.
  const file = useRef(null)
  const has = useStore(s => s.S.routines.length)
  const had = useRef(has)
  useEffect(() => { if (has > had.current && !made.current) { made.current = true; next() } }, [has])   // eslint-disable-line react-hooks/exhaustive-deps
  const flip = id => setOff(o => (o.includes(id) ? o.filter(x => x !== id) : [...o, id]))
  const create = () => {
    if (made.current) return
    made.current = true
    useStore.getState().update(s => { addFirstWorkout(s, routine, { name: KIND[kind](), off }) })
    next()
  }
  return <>
    <h2 id="tour-t">{title}</h2>
    <p id="tour-b">{body}</p>
    <div className="tour-kinds" role="group" aria-label={title}>
      {FIRST_KINDS.map(k => <button key={k} type="button" className={'chip nocap' + (k === kind ? ' on' : '')} aria-pressed={k === kind} onClick={() => { setKind(k); setOff([]) }}>{KIND[k]()}</button>)}
    </div>
    <div className="tour-list">
      {routine.ex.map(e => <button key={e.id} type="button" role="checkbox" aria-checked={!off.includes(e.id)} className="tour-tut tour-pick" onClick={() => flip(e.id)}>
        <span className="tour-tut-m"><span className="tour-tut-t tour-ex">{nameOf(e)}</span></span>
        <Icon name="check" className="tour-pick-k" aria-hidden="true" />
      </button>)}
    </div>
    <Button variant="primary" className="tour-big" disabled={off.length >= routine.ex.length} onClick={create}>{t('Create workout')}</Button>
    <Button variant="ghost" size="sm" icon="download" className="tour-from" onClick={() => file.current.click()}>{t('Import from another app')}</Button>
    <input ref={file} type="file" accept=".csv,.xml,.json,text/csv,text/xml,application/json" style={{ display: 'none' }}
      onChange={ev => { const f = ev.target.files[0]; if (f) importFromApp(f); ev.target.value = '' }} />
  </>
}

// Two of the pictures a finished workout makes (share-cards.js), of a made-up one that is never saved.
function sampleModel(S) {
  const end = Date.now(), w = S.unit === 'lb' ? [135, 185, 95] : [60, 80, 40]
  const entries = ['0025', '0043', '0027'].map((id, i) => ({ id, sets: [8, 8, 6].map(r => ({ w: w[i], r, done: true })) }))
  return shareCardModel({ id: 'tour-share', name: t('Full Body'), d: todayISO(), start: end - 52 * 60000, end, entries }, { unit: S.unit, streak: 4, nameOf })
}
function ShareStep() {
  const [title, body] = FS_COPY['fs-share']()
  const row = useRef(null)
  const S = useStore(s => s.S)
  useEffect(() => {
    let live = true
    const model = sampleModel(S)
    const draw = geo => {
      if (!live) return
      for (const c of row.current?.querySelectorAll('canvas') || []) {
        const ctx = c.getContext?.('2d')
        if (ctx) drawCard(ctx, c.dataset.card, model, { bg: c.dataset.bg, body: geo && (geo[S.body] || geo.male) })
      }
    }
    draw(null)
    import('../lib/body-geometry.js').then(m => draw(m.default)).catch(() => { /* the picture without the body */ })
    return () => { live = false }
  }, [S.unit, S.body])   // eslint-disable-line react-hooks/exhaustive-deps
  return <>
    <h2 id="tour-t">{title}</h2>
    <p id="tour-b">{body}</p>
    <div className="tour-pics" ref={row} role="img" aria-label={t('Example')}>
      <canvas width={W} height={H} data-card="lifts" data-bg="dark" />
      <canvas width={W} height={H} data-card="streak" data-bg="blue" />
    </div>
    <p className="tour-fine">{t('Example')}</p>
  </>
}
function SupportStep() {
  const [title, body] = FS_COPY['fs-support']()
  return <>
    <div className="tour-full-i" style={{ background: 'var(--pink)', color: '#fff' }}><Icon name="heart" /></div>
    <h2 id="tour-t">{title}</h2>
    <p id="tour-b">{body}</p>
    <TipsSection bare />
  </>
}

function HealthStep({ next }) {
  const s = useHealthLink()
  return <>
    <div className="tour-full-i" style={{ background: '#fff', color: '#1F8FFF' }}><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21S3 15.200 3 8.900A4.900 4.900 0 0 1 12 6a4.900 4.900 0 0 1 9 2.900C21 15.200 12 21 12 21z" /></svg></div>
    <h2 id="tour-t">{t('Connect {0}', healthName(s.ios))}</h2>
    <p id="tour-b">{FS_COPY['fs-health']()[1]}</p>
    <ul className="tour-checks">
      <li>{t('Workouts from your other apps')}</li>
      <li>{t('Heart rate and sleep from your watch')}</li>
      <li>{t('You choose what is shared')}</li>
    </ul>
    {s.on ? <b className="tour-okay">{t('Connected')}</b> : s.ready && <HealthButton s={s} onDone={next} className="btn primary tour-big" />}
  </>
}
function AiStep() {
  const [title, body] = FS_COPY['fs-ai']()
  return <>
    <div className="tour-full-i" style={{ background: TILE }} dangerouslySetInnerHTML={{ __html: markSvg('', '#fff') }} />
    <h2 id="tour-t">{title}</h2>
    <p id="tour-b">{body}</p>
    <AiList />
    <p className="tour-fine">{t('Optional. Your AI opens in the browser and asks you first.')}</p>
  </>
}
export const FS_SCREENS = { 'fs-about': AboutStep, 'fs-first': FirstStep, 'fs-share': ShareStep, 'fs-support': SupportStep, 'fs-health': HealthStep, 'fs-ai': AiStep }
