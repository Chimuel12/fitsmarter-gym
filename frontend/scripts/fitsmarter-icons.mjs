#!/usr/bin/env node
/* FitSmarter's own icons, drawn from the spider in src/fitsmarter/mark.js: the default launcher
 * icon (Android legacy, round and adaptive layers, the themed-icon vector), the iPhone app icon,
 * the splash screens on both platforms, and the web icons. The alternate icons stay with
 * scripts/app-icons.mjs.
 *
 * Rendered by headless Google Chrome (no image library to install). Release machine only.
 * Usage: node scripts/fitsmarter-icons.mjs */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { markInner, VIEWBOX, LEGS, LEG_W, TIPS, BODY, BLUE, NAVY } from '../src/fitsmarter/mark.js'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const RES = join(ROOT, 'android/app/src/main/res')
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const SPLASH_BG = '#0c0e12'
const tmp = mkdtempSync(join(tmpdir(), 'fs-icons-'))

// The navy tile behind the spider, lighter at the top.
const tile = `<defs><radialGradient id="bg" cx="50%" cy="22%" r="85%"><stop offset="0" stop-color="#16285a"/><stop offset="1" stop-color="${NAVY}"/></radialGradient></defs>`
/** An SVG `w`×`h`: optional background (`bg`: 'tile', a colour or null), the spider `frac` of the short side high. */
function svg(w, h, { bg = 'tile', frac = 0.7, round = false } = {}) {
  const sh = Math.min(w, h) * frac, s = sh / VIEWBOX[3]
  const tx = w / 2 - (VIEWBOX[0] + VIEWBOX[2] / 2) * s, ty = h / 2 - (VIEWBOX[1] + VIEWBOX[3] / 2) * s
  const fill = bg === 'tile' ? 'url(#bg)' : bg
  const back = !bg ? '' : round ? `<circle cx="${w / 2}" cy="${h / 2}" r="${w / 2}" fill="${fill}"/>` : `<rect width="${w}" height="${h}" fill="${fill}"/>`
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${bg === 'tile' ? tile : ''}${back}`
    + `<g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${s.toFixed(5)})">${markInner(BLUE, bg === 'tile' ? '#0b1530' : bg || NAVY)}</g></svg>`
}

let n = 0
function render(file, w, h, opts) {
  const html = join(tmp, `i${n++}.html`)
  writeFileSync(html, `<!doctype html><style>html,body{margin:0;background:transparent;overflow:hidden}svg{display:block}</style>${svg(w, h, opts)}`)
  execFileSync(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--force-device-scale-factor=1',
    '--default-background-color=00000000', `--window-size=${w},${h}`, `--screenshot=${file}`, 'file://' + html], { stdio: 'ignore' })
  console.log('wrote', file.replace(ROOT + '/', ''), `${w}x${h}`)
}

// Android launcher, per density (48 dp, adaptive layers 108 dp).
const DENS = { ldpi: 0.75, mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 }
for (const [d, k] of Object.entries(DENS)) {
  const px = Math.round(48 * k), ad = Math.round(108 * k)
  render(join(RES, `mipmap-${d}/ic_launcher.png`), px, px, { frac: 0.72 })
  render(join(RES, `mipmap-${d}/ic_launcher_round.png`), px, px, { frac: 0.62, round: true })
  render(join(RES, `mipmap-${d}/ic_launcher_foreground.png`), ad, ad, { bg: null, frac: 0.72 })
  render(join(RES, `mipmap-${d}/ic_launcher_background.png`), ad, ad, { frac: 0 })
}
// Splash screens: the same sizes the files have now, the spider small in the middle.
const size = f => execFileSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', f], { encoding: 'utf8' }).match(/\d+/g).slice(-2).map(Number)
for (const dir of readdirSync(RES).filter(x => x.startsWith('drawable'))) {
  const f = join(RES, dir, 'splash.png')
  try { readFileSync(f) } catch { continue }
  const [w, h] = size(f)
  render(f, w, h, { bg: SPLASH_BG, frac: 0.24 })
}
const IOS = join(ROOT, 'ios/App/App/Assets.xcassets')
for (const f of readdirSync(join(IOS, 'Splash.imageset')).filter(x => x.endsWith('.png'))) render(join(IOS, 'Splash.imageset', f), 2732, 2732, { bg: SPLASH_BG, frac: 0.14 })
render(join(IOS, 'AppIcon.appiconset/AppIcon-512@2x.png'), 1024, 1024, { frac: 0.72 })
// Web.
render(join(ROOT, 'public/icon-512.png'), 512, 512, { frac: 0.72 })
render(join(ROOT, 'public/icon-180.png'), 180, 180, { frac: 0.72 })
render(join(ROOT, 'public/app-icons/default.png'), 512, 512, { frac: 0.72 })

// Android 13 themed icon: the spider alone in one colour, inside the adaptive safe zone.
const v = 768, sc = 330 / VIEWBOX[3], cx = VIEWBOX[0] + VIEWBOX[2] / 2, cy = VIEWBOX[1] + VIEWBOX[3] / 2
writeFileSync(join(RES, 'drawable/ic_launcher_monochrome.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- FitSmarter: the spider (src/fitsmarter/mark.js), for Android 13 themed icons. Written by scripts/fitsmarter-icons.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp"
    android:height="108dp"
    android:viewportWidth="${v}"
    android:viewportHeight="${v}">
    <group android:pivotX="${cx}" android:pivotY="${cy}" android:scaleX="${sc.toFixed(4)}" android:scaleY="${sc.toFixed(4)}" android:translateX="${v / 2 - cx}" android:translateY="${v / 2 - cy}">
        <path android:strokeColor="#FFFFFFFF" android:strokeWidth="${LEG_W}" android:strokeLineJoin="miter" android:strokeMiterLimit="6" android:pathData="${LEGS}" />
        <path android:fillColor="#FFFFFFFF" android:pathData="${TIPS} ${BODY}" />
    </group>
</vector>
`)
// The notification icon (status bar, lock screen): the same spider, filling its 24 dp.
writeFileSync(join(RES, 'drawable/ic_stat_dumbbell.xml'), `<?xml version="1.0" encoding="utf-8"?>
<!-- FitSmarter: the spider (src/fitsmarter/mark.js) as an alpha mask, so white. Written by scripts/fitsmarter-icons.mjs. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="24dp"
    android:height="24dp"
    android:viewportWidth="512"
    android:viewportHeight="512">
    <path android:strokeColor="#FFFFFFFF" android:strokeWidth="${LEG_W + 5}" android:strokeLineJoin="miter" android:strokeMiterLimit="6" android:pathData="${LEGS}" />
    <path android:fillColor="#FFFFFFFF" android:pathData="${TIPS} ${BODY}" />
</vector>
`)
writeFileSync(join(RES, 'values/ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${NAVY}</color>\n</resources>`)
rmSync(tmp, { recursive: true, force: true })
