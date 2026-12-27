// FitSmarter: step one of finishing a workout. A name, how it went, the numbers, a photo and the
// date, then Save. Nothing is saved until then: Back returns to the workout. Part of this AGPL fork.
import { useRef, useState } from 'react'
import { useStore } from '../store/useStore.js'
import { t } from '../lib/i18n.js'
import { NOTE_MAX } from '../lib/history.js'
import { fmtDate, fmtClock, isoOf } from '../lib/format.js'
import { WORKOUT_MEDIA_MAX } from '../lib/media-refs.js'
import { useMediaPicker } from '../components/CustomMediaField.jsx'
import { CustomThumb } from '../components/CustomMedia.jsx'
import Icon from '../components/Icon.jsx'

const local = ts => { const d = new Date(ts); return isoOf(d) + 'T' + d.toTimeString().slice(0, 5) }

/** `stats`: { duration, volume, sets, left } ready to show; onSave({ name, note, media, date, time }). */
export default function SaveWorkout({ stats, close, onSave, onDiscard }) {
  const A = useStore(s => s.S.active)
  const [name, setName] = useState(A?.name || ''), [note, setNote] = useState(A?.note || '')
  const [when, setWhen] = useState(() => local(A?.start || Date.now())), [media, setMedia] = useState([])
  const { pick, busy, busyLabel, warning, storable, showAdd } = useMediaPicker()
  const file = useRef(null), first = useRef(when), saving = useRef(false)
  if (!A) return null
  const add = async e => {
    const files = [...(e.target.files || [])].slice(0, WORKOUT_MEDIA_MAX - media.length)
    e.target.value = ''
    for (const f of files) { const got = await pick(f); if (got) setMedia(m => (m.some(x => x.hash === got.hash) ? m : [...m, got])) }
  }
  const save = () => {
    if (saving.current || busy) return
    saving.current = true
    const moved = when && when !== first.current && new Date(when) <= new Date()
    onSave({ name: name.trim().slice(0, 60), note: note.trim().slice(0, NOTE_MAX), media, ...(moved ? { date: when.slice(0, 10), time: when.slice(11, 16) } : {}) })
  }
  return <div className="fs-save">
    <div className="fs-save-h"><button type="button" className="iconbtn" aria-label={t('Back')} onClick={close}><Icon name="chevronLeft" /></button>
      <h3>{t('Save workout')}</h3><button type="button" className="fs-savebtn" disabled={busy} onClick={save}>{t('Save')}</button></div>
    <div className="fs-save-name"><input value={name} maxLength={60} placeholder={t('Workout title')} aria-label={t('Workout title')} onChange={e => setName(e.target.value)} />
      {name && <button type="button" className="iconbtn sm" aria-label={t('Clear')} onClick={() => setName('')}><Icon name="xmark" /></button>}</div>
    <textarea rows={2} maxLength={NOTE_MAX} value={note} placeholder={t('How did your workout go?')} aria-label={t('How did your workout go?')} onChange={e => setNote(e.target.value)} />
    <div className="fs-save-stats">{[[t('Duration'), stats.duration], [t('Volume'), stats.volume], [t('Sets'), stats.sets]].map(([k, v]) => <div key={k}><span>{k}</span><b>{v}</b></div>)}</div>
    {stats.left > 0 && <p className="small fs-warn">{t('Sets not checked off: {0}. They will not be saved.', stats.left)}</p>}
    {showAdd && storable && <>
      {media.length > 0 && <div className="fs-save-media">{media.map(m => <button type="button" key={m.hash} aria-label={t('Remove photo')} onClick={() => setMedia(l => l.filter(x => x !== m))}><CustomThumb ex={{ custom: true, media: m }} /><Icon name="xmark" /></button>)}</div>}
      {media.length < WORKOUT_MEDIA_MAX && <button type="button" className="fs-save-photo" disabled={busy} onClick={() => file.current?.click()}><Icon name="image" />{busy ? busyLabel : t('Add a photo or video')}</button>}
      {warning && <p className="small fs-warn">{warning}</p>}
      <input ref={file} type="file" accept="image/*,video/*" multiple hidden onChange={add} />
    </>}
    {!A.backfill && <label className="fs-save-row"><Icon name="calendar" /><span>{t('Date')}</span><b>{when ? `${fmtDate(when.slice(0, 10), true)}, ${fmtClock(new Date(when).getTime())}` : ''}</b><Icon name="chevronRight" />
      <input type="datetime-local" value={when} max={local(Date.now())} onChange={e => e.target.value && setWhen(e.target.value)} /></label>}
    {onDiscard && <button type="button" className="fs-save-discard" onClick={onDiscard}>{t('Discard workout')}</button>}
  </div>
}
