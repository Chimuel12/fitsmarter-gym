// FitSmarter: the gym apps people log their workouts in instead (2.16.4, Home's "Using another gym
// app"). Their sessions reach this phone's Health Connect (Apple Health on iPhone) and come back as
// Gym sessions (lib/activities.js); FitSmarter only opens the app to log. Part of this AGPL fork.
//
// The ten most downloaded gym apps on Google Play for logging a gym workout (December 2026, by the
// store's download bands: 10M+ first, then 5M+), plus Technogym from the 1M+ band. Running, food
// and step apps (Strava, MyFitnessPal, Google Fit) are left out: they are not where a gym session is
// logged. Each shows the icon it has on this phone when
// installed (fitsmarter/logos.jsx), else its initial on `color`: no logo files are shipped. Each Android package is also listed in
// AndroidManifest.xml <queries>, or Android cannot open it.

// `hc: false`: its maker does not list Health Connect among what it connects to on Android (Technogym
// names Google Fit and Samsung Health, December 2026), so its workouts may never reach this phone's
// store and the app says so instead of promising them.
export const GYM_APPS = [
  { id: 'planetfitness', color: '#6B2C91', name: 'Planet Fitness', android: 'com.planetfitness', ios: 399857015 },
  { id: 'ntc', color: '#111111', name: 'Nike Training Club', android: 'com.nike.ntc', ios: 301521403 },
  { id: 'gymlog', color: '#1E7BE5', name: 'Gym Workout Tracker', android: 'gymworkout.gym.gymlog.gymtrainer', ios: 1602190236 },
  { id: 'gymwp', color: '#E5482D', name: 'Gym WP', android: 'com.lealApps.pedro.gymWorkoutPlan', ios: 1524374229 },
  { id: 'hevy', color: '#1D83F1', name: 'Hevy', android: 'com.hevy', ios: 1458862350 },
  { id: 'jefit', color: '#1BA1E2', name: 'JEFIT', android: 'je.fit', ios: 449810000 },
  { id: 'lyfta', color: '#7A4DFF', name: 'Lyfta', android: 'com.lyfta', ios: 6443740936 },
  { id: 'virtuagym', color: '#F28C00', name: 'Virtuagym', android: 'digifit.virtuagym.client.android', ios: 808207399 },
  { id: 'basicfit', color: '#FF6A00', name: 'Basic-Fit', android: 'com.basicfit.trainingApp', ios: 1588263601 },
  { id: 'technogym', color: '#D9A400', name: 'Technogym', android: 'com.technogym.tgapp', ios: 976506047, hc: false },
]

/** The app chosen in S.gymApp (an id; `true` from before the list meant Technogym), or null. */
export function gymAppOf(S) {
  const v = S?.gymApp
  if (!v) return null
  if (v === true) return GYM_APPS.find(a => a.id === 'technogym')
  return GYM_APPS.find(a => a.id === v) || null
}

/** The apps whose name holds the search, in list order. */
export function searchGymApps(q) {
  const k = String(q || '').toLowerCase().replace(/[^a-z0-9]/g, '')
  return k ? GYM_APPS.filter(a => a.name.toLowerCase().replace(/[^a-z0-9]/g, '').includes(k)) : GYM_APPS
}

export const REQUEST_TO = '4paolobertini@gmail.com'

/** A mailto: link asking for another app to be added, with what was typed in the search. */
export function requestAppMail(name = '') {
  const app = String(name || '').trim().slice(0, 80)
  const subject = app ? `FitSmarter: please add ${app}` : 'FitSmarter: please add a gym app'
  const body = `Hi,\n\nPlease add this gym app to FitSmarter's "Using another gym app" list:\n\nApp name: ${app}\nStore link (optional): \n\nThanks!`
  return `mailto:${REQUEST_TO}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
