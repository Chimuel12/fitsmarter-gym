// FitSmarter: the exercise picker of Exercise progress. Pictures side by side, slid like a
// roulette: the one that stops in the middle is the one shown below. Part of this AGPL fork.
import { useEffect, useRef } from 'react'
import { t } from '../lib/i18n.js'
import { Thumb } from '../components/Media.jsx'
import { exOr } from '../lib/exercises.js'

/** Which item sits nearest the middle. `items`: [{ left, width }], `mid` in the same coordinates. */
export function nearest(items, mid) {
  let best = 0, gap = Infinity
  items.forEach((b, i) => { const g = Math.abs(b.left + b.width / 2 - mid); if (g < gap) { gap = g; best = i } })
  return best
}

export default function ExerciseWheel({ ids, value, nameOf, onChange }) {
  const box = useRef(null), tm = useRef(null), mine = useRef(null), raf = useRef(0)
  const cells = () => [...(box.current?.children || [])].filter(c => c.dataset.ex)
  const centre = (id, smooth) => {
    const el = box.current, c = cells().find(x => x.dataset.ex === String(id))
    if (!el || !c) return
    const a = el.getBoundingClientRect(), b = c.getBoundingClientRect()
    el.scrollBy({ left: b.left + b.width / 2 - (a.left + a.width / 2), behavior: smooth ? 'smooth' : 'auto' })
  }
  // cells shrink and fade away from the middle, straight on the element: no render while it slides
  const paint = () => {
    raf.current = 0
    const el = box.current
    if (!el) return
    const a = el.getBoundingClientRect(), mid = a.left + a.width / 2
    for (const c of cells()) {
      const b = c.getBoundingClientRect(), far = Math.min(1, Math.abs(b.left + b.width / 2 - mid) / (a.width / 2 || 1))
      c.firstElementChild.style.transform = `scale(${(1 - far * 0.34).toFixed(3)})`
      c.style.opacity = (1 - far * 0.6).toFixed(3)
    }
  }
  const slid = () => {
    if (!raf.current) raf.current = requestAnimationFrame(paint)
    clearTimeout(tm.current)
    tm.current = setTimeout(() => {
      const el = box.current, list = cells()
      if (!el || !list.length) return
      const a = el.getBoundingClientRect()
      const id = list[nearest(list.map(c => c.getBoundingClientRect()), a.left + a.width / 2)].dataset.ex
      const hit = ids.find(x => String(x) === id)
      if (hit != null && hit !== value) { mine.current = hit; onChange(hit) }
    }, 140)
  }
  // chosen elsewhere (the search): bring it to the middle; chosen by sliding it is there already
  useEffect(() => { if (mine.current !== value) centre(value, false); mine.current = value; paint() }, [value, ids.length])
  useEffect(() => () => { clearTimeout(tm.current); cancelAnimationFrame(raf.current) }, [])
  const key = e => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    const next = step && ids[ids.indexOf(value) + step]
    if (next) { e.preventDefault(); centre(next, true) }
  }
  return <div className="fs-wheel" ref={box} onScroll={slid} onKeyDown={key} role="listbox" tabIndex={0} aria-label={t('Exercise')}>
    <span className="fs-wheel-pad" aria-hidden="true" />
    {ids.map(id => <button type="button" key={id} data-ex={id} role="option" tabIndex={-1} aria-selected={id === value} aria-label={nameOf(id)} onClick={() => centre(id, true)}>
      <span><Thumb ex={exOr(id)} /></span></button>)}
    <span className="fs-wheel-pad" aria-hidden="true" />
  </div>
}
