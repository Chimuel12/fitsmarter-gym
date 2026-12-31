// Plan > Scan a QR code: the gym check-in's scanner (lib/scan.js: a native reader in the phone apps,
// components/CameraScan.jsx with jsQR in a browser and the F-Droid build), pointed at FitSmarter's
// own codes. What it read goes where a tap on the same link would go (lib/scan-route.js): a
// friend's routine to its preview, a library routine to the import sheet, a sticker link to the
// sticker's action. Anything else is shown back, so you can see what the camera actually saw.
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { scanCode, webScanner } from '../lib/scan.js'
import { keepScanned } from '../lib/compete-live.js'
import { routeScannedText, shownText } from '../lib/scan-route.js'
import { openRoutinePayload, openWorkout } from './RoutineShare.jsx'
import { openLibraryLink } from './LibraryLink.jsx'
import { handleTagLink } from './Nfc.jsx'
import { workoutIdFromUrl } from '../fitsmarter/workout-link.js'
import CameraScan from './CameraScan.jsx'

const ui = () => useUI.getState()

async function indexAddress() {
  try { return (await import('../lib/routine-library.js')).indexUrl() } catch { return null }
}

/** Sends what a scan read to its handler. Resolves the route it took (tests read it). */
export async function handleScannedText(text, { indexAddress: at } = {}) {
  const route = routeScannedText(text, { workoutId: workoutIdFromUrl, indexAddress: at === undefined ? await indexAddress() : at })
  if (route.kind === 'routine-link') await openRoutinePayload(route.payload)
  else if (route.kind === 'library') await openLibraryLink(route.link)
  else if (route.kind === 'workout') await openWorkout(route.id)
  else if (route.kind === 'live') { keepScanned(route.secret); location.hash = '#/compete' }
  else if (route.kind === 'tag') handleTagLink(route.url)
  else ui().toast(t('That’s not a FitSmarter code: {0}', shownText(route.text) || '?'))
  return route
}

/** Opens the camera, reads one code and handles it. */
export async function scanQrCode() {
  const camera = () => ui().openSheet(close => <CameraScan importPhoto onImportError={msg => ui().toast(msg)} onCancel={close} onFound={code => { close(); handleScannedText(code?.value) }} />)
  if (await webScanner()) { camera(); return }
  try {
    const code = await scanCode()
    if (code) await handleScannedText(code.value)
  } catch (e) {
    if (e?.message === 'permission-denied') { ui().toast(t('Camera permission is needed to scan. Enable it in Settings.')); return }
    // The phone's scanner is not there or failed (no Play services, a download still on its way):
    // our own camera instead, which also takes a photo of the code.
    camera()
  }
}
