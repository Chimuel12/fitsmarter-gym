// FitSmarter: a row of cards slid sideways with a finger, a bar under it showing how far along you
// are. The bar can be dragged too, for a mouse. Part of this AGPL fork.
import { Children, useEffect, useRef, useState } from 'react'

export default function SlideRow({ label, children }) {
  const box = useRef(null), track = useRef(null)
  const [bar, setBar] = useState({ w: 1, x: 0 })
  const measure = () => {
    const el = box.current
    if (!el || !el.scrollWidth) return
    const w = Math.min(1, el.clientWidth / el.scrollWidth), room = el.scrollWidth - el.clientWidth
    setBar({ w, x: room > 0 ? Math.abs(el.scrollLeft) / room : 0 })
  }
  const n = Children.count(children)
  useEffect(() => {
    measure()
    if (typeof ResizeObserver === 'undefined' || !box.current) return
    const ro = new ResizeObserver(measure)
    ro.observe(box.current)
    return () => ro.disconnect()
  }, [n])
  const drag = e => {
    const el = box.current, r = track.current?.getBoundingClientRect()
    if (!el || !r?.width || (e.type === 'pointermove' && !(e.buttons & 1))) return
    if (e.type === 'pointerdown') e.currentTarget.setPointerCapture?.(e.pointerId)
    const at = Math.max(0, Math.min(1, ((e.clientX - r.left) / r.width - bar.w / 2) / (1 - bar.w || 1)))
    el.scrollLeft = at * (el.scrollWidth - el.clientWidth) * (getComputedStyle(el).direction === 'rtl' ? -1 : 1)
  }
  return <div className="fs-slide">
    <div className="fs-slide-row" ref={box} onScroll={measure} role="group" aria-label={label}>{children}</div>
    {bar.w < 0.99 && <div className="fs-slide-bar" aria-hidden="true" onPointerDown={drag} onPointerMove={drag}>
      <div className="fs-slide-track" ref={track}><i style={{ width: bar.w * 100 + '%', left: bar.x * (1 - bar.w) * 100 + '%' }} /></div>
    </div>}
  </div>
}
