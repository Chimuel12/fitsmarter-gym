// FitSmarter: what its own tour says (lib/tour.js FS_STEPS) and the two stops that are a screen of
// their own, where something can be connected on the spot. Loaded with the tour's chunk only.
// Part of this AGPL fork.
import { t } from '../lib/i18n.js'
import { AiList } from './AiConnect.jsx'
import { HealthButton, healthName, useHealthLink } from './HealthLink.jsx'
import { TILE, markSvg } from './mark.js'

// Literal t() calls, so check-source-strings sees every one.
export const FS_COPY = {
  'fs-week': () => [t('Start here'), t('Slide through your next workouts and tap Start.')],
  'fs-streak': () => [t('Your streak'), t('Train at least once a week and the fire keeps burning.')],
  'fs-routines': () => [t('Your routines'), t('Make one, or take a ready-made plan from Explore. Then tap Start and log your sets.')],
  'fs-body': () => [t('Your body'), t('Muscles light up as you train them.')],
  'fs-compete': () => [t('Live'), t('Hold two phones together and see each other’s workouts for a day.')],
  'fs-health': () => [t('Connect Google Health'), t('Your workouts, weight, heart rate and sleep in one place.')],
  'fs-ai': () => [t('Train with your AI'), t('Say “I did 3 sets of bench at 60 kg” and it is saved here.')],
  'fs-settings': () => [t('Everything else is in Settings'), t('Your cloud, calendar, AI, units and timers. This tour is there too, under About & updates.')],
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
export const FS_SCREENS = { 'fs-health': HealthStep, 'fs-ai': AiStep }
