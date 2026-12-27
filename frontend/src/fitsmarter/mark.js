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

// The spider as the app's tile shows it: solid, with a dumbbell cut out of its body (fill-rule
// evenodd), on a 512 grid. It signs the pictures people share (share-cards.js).
export const SPIDER = 'M187.9 19L178.4 30.8L168.8 49.7L162.1 65.1L154 92.2L147.6 126.5L145.9 148L145.9 167.9L148 171.4L202.5 213.7L206.8 219.1L193.1 216.1L171.3 209.5L163 208.3L125 196.5L116.5 174.3L110.2 142.7L107.2 112.2L107.3 77.5L100.9 91.9L96.6 113.3L94.6 134.4L95 157.4L100.6 193.9L105.1 208.6L107.7 213.8L132.9 220.9L156.2 225.9L203 239.1L157 252.3L145.3 254.6L99 267.7L88.1 269.7L75.4 274.1L72.8 285L71.2 300L71.5 326.4L75.5 353.5L85.1 386.7L91.6 401.3L100.1 416.7L102.4 419.3L103.2 419L94 371.2L91.3 346.7L91.2 316.6L93.1 299.7L95.3 290.6L102.8 287.5L122 282.8L165.7 269.6L204 260L202.5 262.4L195 267.8L191.1 269.6L172.8 282.5L131 308.9L127.2 312.1L126.7 313.6L127.4 338.4L130.4 367.1L134.7 386.3L144.6 417.9L150.3 431.4L163.4 457L175.4 475.5L186.1 487.5L188.2 488.7L187.5 485.3L174.5 457.4L159.8 413.7L151 369.8L148.1 344.1L147.5 325.6L148 323.4L151 320.7L179.8 300L193.1 291.7L193.9 291.8L193.8 292.9L189.1 308.7L187.7 332.4L189.6 350.5L196.4 368.2L208 386.3L223.2 401L238.3 410.6L253.4 417.4L258.3 417.5L262 416.4L274.1 410.4L288.4 401.3L304 386.3L315.6 368.2L322.4 350.5L324.3 332.4L322.9 308.7L318.1 291.8L329.8 298.4L361 320.7L364 323.4L364.5 325.3L363.1 353.1L358.4 385.1L352.5 411.1L347.5 429.1L338.2 453.6L337.5 457.4L324.5 485.3L324.1 488.8L336.6 475.5L348.6 457L361.7 431.4L367.4 417.9L377.3 386.3L381.6 367.1L384.8 335.1L385.1 312.8L381.3 309.1L367.1 299.4L360.1 295.9L320.9 269.6L317 267.8L309.8 262.8L307.7 260.1L315.1 261.3L346.3 269.6L390 282.8L409.2 287.5L416.8 290.7L418.9 299.7L420.8 316.6L420.7 346.7L418 371.2L408.8 419.4L411.9 416.7L420.4 401.3L426.9 386.6L435.9 356.1L438.9 341.1L440.7 323L441.1 306.1L439.2 285L436.3 273.8L423.9 269.7L413 267.7L366.7 254.6L355 252.3L309 239.1L355.8 225.9L395.7 216.6L404.7 213.5L411.4 193.9L415.7 169.8L417.5 148.3L417.2 131.4L415.4 113.3L411.2 92.2L407.9 83.2L405.1 77.9L404.3 78.3L404.8 112.2L401.4 145.3L395.5 174.3L390.9 187.9L387 196.5L349 208.3L340.7 209.5L318.9 216.1L305.2 219.1L309.5 213.7L364 171.4L366.1 167.9L366 144.9L363.7 120.5L359.1 96.8L352.1 71.5L348.7 62.1L336.6 36.1L333.3 30.5L323.8 19.1L324 23L332.2 46.7L336.4 62.1L341.5 91.9L344.9 127.6L344.3 160.4L306.4 192.4L295.5 200L288.9 186.4L290.8 175.8L289.1 166.1L284.3 158.1L277.7 151L272 149.1L274.5 161.9L273.9 166.8L271.8 172L261.6 169.1L256 168.7L250.4 169.1L240.9 172.2L239.5 170.9L237.5 163.4L240 149.5L239.1 149L234.8 150.6L229.6 155.7L223 165.6L221.2 175.8L223.1 186.7L217.2 199.5L216.1 199.9L205.6 192.3L168 160.8L167.4 159.2L167.1 126.9L170.5 91.9L174.9 65.1L179.7 47.1L188.2 22.2Z M228.1 308L233.4 308.7L234.7 313.6L234.5 356.1L233 358.1L228.5 358.4L224 358.1L222.1 356.5L221.7 347.5L222 311L223.6 308.6Z M283.5 308L288 308.4L289.8 310.2L290.4 322.6L290 356.1L288 358.1L283.9 358.4L278.6 357.9L277.5 356.1L277.3 352.8L277.4 311.7L279 308.4Z M214.6 315L218.4 315.6L219.3 318.1L219.3 347.5L218.4 350.8L213.1 351.3L210.1 350.5L209.1 348.2L209 319.2L210.1 316.1Z M297.4 315L301.9 316.1L303 319.2L302.9 348.2L301.9 350.5L298.9 351.3L293.6 350.8L292.7 347.5L292.7 318.1L293.6 315.6Z M204 328.1L205.7 328.3L206.2 329.8L206.1 337.7L204.8 338.7L203.1 338.1L202.5 336.2L202.7 329Z M242.1 328L273.7 328.2L274.4 330.2L274.1 338.1L269.9 338.9L238.3 338.5L237.8 328.7Z M308 328.1L309.3 329L309.5 336.2L308.9 338.1L307.2 338.7L305.9 337.7L305.8 329.8L306.3 328.3Z'
/** The solid spider on a canvas, `h` high, its left edge at x, its top at y. → its width. */
export function drawSpiderOn(ctx, x, y, h, color = '#fff') {
  const s = h / 470
  ctx.save(); ctx.translate(x - 71 * s, y - 19 * s); ctx.scale(s, s)
  ctx.fillStyle = color; ctx.fill(new Path2D(SPIDER), 'evenodd'); ctx.restore()
  return 370 * s
}
