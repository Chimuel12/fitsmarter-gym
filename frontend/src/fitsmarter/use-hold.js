// FitSmarter: press and hold (or a right click, or the menu key) for a card's options, instead of a
// ⋯ button on it. A tap keeps doing what it does; a finger that moves is scrolling. Part of this
// AGPL fork.
import { useEffect, useRef } from 'react'

export const HOLD_MS = 450
const MOVE_PX = 10

// Letting go after a hold is not a tap, not even on the options that just opened under the finger.
function swallowRelease() {
  const click = e => { e.preventDefault(); e.stopPropagation(); off() }
  const off = () => { document.removeEventListener('click', click, true); document.removeEventListener('pointerup', up, true); document.removeEventListener('pointercancel', up, true) }
  const up = () => setTimeout(off, 80)
  document.addEventListener('click', click, true)
  document.addEventListener('pointerup', up, true)
  document.addEventListener('pointercancel', up, true)
}

/** Handlers for the element: spread them on it. `fn` opens the options. */
export function useHold(fn) {
  const r = useRef({ id: 0, x: 0, y: 0, fired: false }), cb = useRef(fn)
  cb.current = fn
  const stop = () => { clearTimeout(r.current.id); r.current.id = 0 }
  useEffect(() => stop, [])
  return {
    onPointerDown: e => {
      stop(); r.current.fired = false
      if (e.button) return
      r.current.x = e.clientX; r.current.y = e.clientY
      r.current.id = setTimeout(() => { r.current.id = 0; r.current.fired = true; swallowRelease(); try { navigator.vibrate?.(12) } catch { /* none here */ } cb.current() }, HOLD_MS)
    },
    onPointerMove: e => { if (r.current.id && Math.hypot(e.clientX - r.current.x, e.clientY - r.current.y) > MOVE_PX) stop() },
    onPointerUp: stop, onPointerCancel: stop, onPointerLeave: stop,
    onContextMenu: e => { e.preventDefault(); stop(); if (!r.current.fired) cb.current() },
  }
}
