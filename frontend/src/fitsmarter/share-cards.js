// FitSmarter: the pictures of a finished workout to share, one idea each: what you did, the
// numbers, the muscles, the weight, the records. White type on no background at all (to lay over a
// photo or a story), on navy, on blue or on a photo of yours, signed with the spider and the name.
// Drawing only; the screen is FinishShare.jsx. Part of this AGPL fork.
import { t } from '../lib/i18n-core.js'
import { drawView, drawIcon, viewAspect, wrapText, CARD_FONT, TROPHY, FLAME, FLAME_COLOR } from '../lib/workout-card.js'
import { drawSpiderOn } from './mark.js'

export const W = 1080, H = 1350
export const BACKGROUNDS = ['clear', 'dark', 'blue', 'photo']
const PAD = 84, FOOT = 1180
const SHADES = { sil: 'rgba(214,224,242,.42)', levels: ['rgba(214,224,242,.62)', '#A9C8FF', '#7FB0FF', '#4C8DFF', '#1F6BFF'] }
const ON_BLUE = { sil: 'rgba(255,255,255,.3)', levels: ['rgba(255,255,255,.4)', '#BFD8FF', '#D6E6FF', '#EAF2FF', '#FFFFFF'] }

/** The cards this workout has something to say on, in order. `model`: lib/share-card.js. */
export function cardsOf(model, { kg = 0 } = {}) {
  return [model.lifts.length && 'lifts', 'stats', model.levels && 'body', kg > 0 && 'volume', model.lifts.some(l => l.pr) && 'records', model.streak > 1 && 'streak'].filter(Boolean)
}
/** The workout as text, for Copy text. */
export function shareText(model) {
  const stat = id => model.stats.find(s => s.id === id)?.value
  return [model.title, [stat('duration'), stat('volume'), t('{0} sets', stat('sets'))].filter(Boolean).join(' · '), '',
    ...model.lifts.map(l => `${l.sets}x ${l.name}${l.best ? ` (${l.best})` : ''}`), '', 'FitSmarter'].join('\n').replace(/\n{3,}/g, '\n\n')
}
/** The message that goes with the picture, `url` the workout's own page (workout-link.js). */
export function shareMessage(target, model, url) {
  if (target !== 'x') return `Check out my workout on FitSmarter! 💪\n${url}`
  const vol = model.stats.find(s => s.id === 'volume')?.value
  return `I just ${vol && !/^0\b/.test(vol) ? 'lifted ' + vol : 'finished ' + model.title} on FitSmarter 💪\n\n${url}`
}

/** Paints one card on a W × H canvas context. */
export function drawCard(ctx, id, model, { bg = 'clear', photo = null, body = null, user = '', like = '' } = {}) {
  const text = (s, x, y, size, { weight = 700, color = '#fff', align = 'left', max = W - 2 * PAD } = {}) => {
    ctx.font = `${weight} ${size}px ${CARD_FONT}`; ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = 'alphabetic'
    let str = String(s)
    while (str.length > 1 && ctx.measureText(str).width > max) str = str.replace(/…$/, '').slice(0, -1).trimEnd() + '…'
    ctx.fillText(str, x, y)
  }
  // as large as fits on one line
  const big = (s, x, y, size, opt = {}) => {
    const max = opt.max || W - 2 * PAD
    ctx.font = `${opt.weight || 800} ${size}px ${CARD_FONT}`
    const w = ctx.measureText(String(s)).width
    text(s, x, y, w > max ? Math.floor(size * max / w) : size, { weight: 800, ...opt, max: max + 2 })
  }
  const measure = (s, weight, size) => { ctx.font = `${weight} ${size}px ${CARD_FONT}`; return ctx.measureText(String(s)).width }
  const blue = bg === 'blue' ? '#D9E8FF' : '#6FA6FF', dim = 'rgba(255,255,255,.78)', shades = bg === 'blue' ? ON_BLUE : SHADES
  // The places are measured for the man's figure; a taller one (the woman's) is drawn as high, not as wide.
  const view = (v, cx, y, max) => {
    if (!body?.[v] || !model.levels) return
    const a = viewAspect(body[v]), w = max * Math.min(1, 1.77 / a)
    drawView(ctx, body[v], { x: cx - w / 2, y, w, h: w * a }, model.levels, shades)
  }
  const stat = k => model.stats.find(s => s.id === k)?.value

  ctx.clearRect(0, 0, W, H)
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0
  if (bg === 'photo' && photo) {
    const k = Math.max(W / photo.width, H / photo.height)
    ctx.drawImage(photo.image, (W - photo.width * k) / 2, (H - photo.height * k) / 2, photo.width * k, photo.height * k)
    ctx.fillStyle = 'rgba(0,0,0,.42)'; ctx.fillRect(0, 0, W, H)
  } else if (bg !== 'clear') {
    const g = ctx.createLinearGradient(0, 0, W * 0.4, H)
    for (const [i, c] of (bg === 'blue' ? ['#2B7BFF', '#0B4FE0'] : ['#111A33', '#060B18']).entries()) g.addColorStop(i, c)
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H)
  }
  if (bg === 'clear' || bg === 'photo') { ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 14 }   // readable over anything

  const title = (y = 170) => { big(model.title, PAD, y, 84); text(model.date, PAD, y + 58, 38, { weight: 500, color: dim }) }
  if (id === 'lifts') {
    title()
    const shown = model.lifts.slice(0, model.lifts.length > 9 ? 8 : 9), wide = model.levels && body ? 640 : W - 2 * PAD
    shown.forEach((l, i) => {
      const y = 340 + i * 88, n = l.sets + 'x'
      text(n, PAD, y, 46, { weight: 800, color: blue }); const w = Math.max(82, measure(n, 800, 46) + 18)
      text(l.name, PAD + w, y, 46, { weight: 600, max: wide - w })
    })
    if (model.lifts.length > shown.length) text(t('+{0} more', model.lifts.length - shown.length), PAD, 340 + shown.length * 88, 42, { weight: 500, color: dim })
    view('front', 890, 300, 232); view('back', 890, 730, 232)
  } else if (id === 'stats') {
    title()
    const list = [['duration', t('Duration')], ['volume', t('Volume')], ['sets', t('Sets')], ['prs', t('PRs')]].filter(([k]) => stat(k) && stat(k) !== '–').slice(0, 4)
    list.forEach(([k, label], i) => { const y = 400 + i * 205; text(label, PAD, y - 88, 42, { weight: 600, color: blue }); big(stat(k), PAD, y, 96, { max: 520 }) })
    view('front', 800, 330, 430)
  } else if (id === 'body') {
    big(model.title, W / 2, 170, 80, { align: 'center' }); text(t('What I trained'), W / 2, 232, 42, { weight: 500, color: dim, align: 'center' })
    view('front', 300, 290, 440); view('back', 780, 290, 440)
  } else if (id === 'volume') {
    text(t('I lifted'), W / 2, 420, 60, { weight: 600, color: blue, align: 'center' })
    big(stat('volume'), W / 2, 620, 210, { align: 'center' })
    wrapText(like || t('In one workout.'), W - 2 * PAD, s => measure(s, 600, 52), 3).forEach((l, i) => text(l, W / 2, 740 + i * 70, 52, { weight: 600, color: dim, align: 'center' }))
    text(model.title + ' · ' + model.date, W / 2, 1040, 40, { weight: 500, color: dim, align: 'center' })
  } else if (id === 'records') {
    const prs = model.lifts.filter(l => l.pr).slice(0, 5)
    drawIcon(ctx, TROPHY, { x: W / 2 - 100, y: 110, size: 200, color: '#FFD60A' })
    big(prs.length === 1 ? t('New record') : t('{0} new records', prs.length), W / 2, 430, 92, { align: 'center' })
    prs.forEach((l, i) => { const y = 570 + i * 124; text(l.name, W / 2, y, 48, { weight: 600, align: 'center' }); if (l.best) text(l.best, W / 2, y + 52, 42, { weight: 800, color: blue, align: 'center' }) })
  } else if (id === 'streak') {
    drawIcon(ctx, FLAME, { x: W / 2 - 170, y: 160, size: 340, color: FLAME_COLOR, fill: true })
    big(model.streak, W / 2, 760, 260, { align: 'center' }); text(t('weeks in a row'), W / 2, 860, 64, { weight: 700, align: 'center' })
    text(model.title + ' · ' + model.date, W / 2, 960, 40, { weight: 500, color: dim, align: 'center' })
  }
  const w = drawSpiderOn(ctx, PAD, FOOT - 14, 112)
  text('FitSmarter', PAD + w + 24, FOOT + 62, 60, { weight: 800 })
  if (user) text(user, W - PAD, FOOT + 60, 40, { weight: 500, color: dim, align: 'right', max: 380 })
  ctx.shadowColor = 'transparent'; ctx.shadowBlur = 0
}
