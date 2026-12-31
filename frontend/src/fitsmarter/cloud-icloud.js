// FitSmarter: Apple iCloud as the cloud (cloud.js is the sync, this is the way in). iPhone and iPad.
//
// The phone's own iCloud account, so there is no sign-in and no key: the files are records in the
// private database of that account (ios/App/App/ICloudPlugin.swift), which only the user can read.
// They are not files someone can open, so the two an AI would read are not written there; the AI
// connector does not need them.
import { t } from '../lib/i18n.js'
import { within } from './compete.js'

export const label = 'iCloud'
/** Only in an iPhone build signed for iCloud: MainViewController.swift says so before the page starts. */
export const available = () => typeof window !== 'undefined' && window.__fsICloud === true
export const aiFiles = false      // no "FitSmarter for AI.md" and inbox here
export const phoneAccount = true  // the phone's account: nothing to choose or change in the app

const err = (code, message) => Object.assign(new Error(message), { code })
let plugin = null
// Never return the plugin itself from an async function (cloud-google.js says why).
const native = async () => { if (!plugin) plugin = { I: (await import('@capacitor/core')).registerPlugin('ICloud') }; return plugin }

async function ask(what, arg, ms) {
  const { I } = await native()
  try { return await within(I[what](arg), ms, 'iCloud') } catch (e) {
    if (e?.code === 'no-account') throw err('no-account', t('This phone is not signed in to iCloud. Sign in in the Settings app, then try again.'))
    if (e?.code === 'full') throw err('full', t('Your iCloud storage is full.'))
    if (e?.code === 'changed') throw err('changed', 'iCloud: another device saved at the same moment')
    throw err(e?.code || 'network', 'iCloud: ' + (e?.message || e))
  }
}

export function forget() { /* no key is kept */ }
export async function token() { await ask('ready', {}, 20e3); return 'icloud' }
export const account = async () => ({ email: '', folderName: 'iCloud' })
/** A file by name: its text, or null when iCloud says there is none. Anything else is an error. */
export async function read(tok, name) {
  const r = await ask('read', { name }, 45e3)
  return typeof r?.text === 'string' ? r.text : null
}
export async function write(tok, name, body) { await ask('write', { name, text: body }, 45e3) }
