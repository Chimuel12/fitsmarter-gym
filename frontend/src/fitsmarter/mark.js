// FitSmarter's mark: an emblem spider (original artwork) whose body is a dumbbell: a small plate for
// the head, the bar, and a big plate for the abdomen, with eight angular blade legs. Blue on navy.
// Used by the logo lockup, the share-card canvas, printouts and the loading screen; the launcher
// icons and splash screens are drawn from the same shapes (scripts/fitsmarter-icons.mjs).
export const BLUE = '#4C8DFF'
export const NAVY = '#060B18'
export const VIEWBOX = [30, 22, 452, 458]          // x, y, w, h around the figure (512 grid)
export const ASPECT = VIEWBOX[2] / VIEWBOX[3]

// The legs: one polyline per leg, stroked with square (miter) knees, then a pointed tip.
export const LEGS = 'M268 196 L350 136 L364 76 M244 196 L162 136 L148 76 M280 212 L398 184 L448 124 M232 212 L114 184 L64 124 M280 238 L398 276 L446 346 M232 238 L114 276 L66 346 M268 254 L342 336 L348 414 M244 254 L170 336 L164 414'
export const LEG_W = 27
export const TIPS = 'M377 80.2 L372 28 L350.4 75.8Z M161.6 75.8 L140 28 L135 80.2Z M457.1 134.1 L476 90 L436.3 117Z M75.7 117 L36 90 L54.9 134.1Z M432.8 349.5 L464 388 L457.6 338.8Z M54.4 338.8 L48 388 L79.2 349.5Z M334.4 412.5 L350 474 L361.4 411.6Z M150.6 411.6 L162 474 L177.6 412.5Z'
// The dumbbell body: head plate, bar, abdomen plate.
export const BODY = 'M238.8 137 L273.2 137 L295 160 L273.2 183 L238.8 183 L217 160Z M241 176 H271 V256 H241Z M256 244 L322 272 L312 348 L256 430 L200 348 L190 272Z'
// The engraved lines on the plates and the bar's grip, in the background colour.
export const DETAIL_STROKES = [['M256 270 L298 288 L292 340 L256 394 L220 340 L214 288Z', 6], ['M244.6 148 L267.4 148 L282 160 L267.4 172 L244.6 172 L230 160Z', 5]]
export const DETAIL_FILL = 'M253 180 H259 A3 3 0 0 1 262 183 V239 A3 3 0 0 1 259 242 H253 A3 3 0 0 1 250 239 V183 A3 3 0 0 1 253 180Z'

/** The figure as SVG markup for a viewBox of VIEWBOX, in `color`; `detail` draws the engraving (null: none). */
export function markInner(color = BLUE, detail = NAVY) {
  return `<path d="${LEGS}" fill="none" stroke="${color}" stroke-width="${LEG_W}" stroke-linejoin="miter" stroke-miterlimit="6"/>`
    + `<path d="${TIPS} ${BODY}" fill="${color}"/>`
    + (detail ? DETAIL_STROKES.map(([d, w]) => `<path d="${d}" fill="none" stroke="${detail}" stroke-width="${w}" stroke-linejoin="round"/>`).join('')
      + `<path d="${DETAIL_FILL}" fill="${detail}"/>` : '')
}
export const markSvg = (cls = '', color = BLUE, detail = NAVY) => `<svg class="${cls}" viewBox="${VIEWBOX.join(' ')}" aria-hidden="true">${markInner(color, detail)}</svg>`
/** Draw the figure on a canvas, `h` high, its left edge at x, centred on y. */
export function drawMarkOn(ctx, x, y, h, color = BLUE, detail = NAVY) {
  const s = h / VIEWBOX[3]
  ctx.save()
  ctx.translate(x - VIEWBOX[0] * s, y - (VIEWBOX[1] + VIEWBOX[3] / 2) * s)
  ctx.scale(s, s)
  ctx.strokeStyle = color; ctx.fillStyle = color; ctx.lineJoin = 'miter'; ctx.miterLimit = 6; ctx.lineWidth = LEG_W
  ctx.stroke(new Path2D(LEGS))
  ctx.fill(new Path2D(TIPS + ' ' + BODY))
  if (detail) {
    ctx.strokeStyle = detail; ctx.fillStyle = detail; ctx.lineJoin = 'round'
    for (const [d, w] of DETAIL_STROKES) { ctx.lineWidth = w; ctx.stroke(new Path2D(d)) }
    ctx.fill(new Path2D(DETAIL_FILL))
  }
  ctx.restore()
}
