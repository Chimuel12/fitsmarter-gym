// FitSmarter: the marks of the services it connects to, only to say which ones work with it.
// ChatGPT, Gemini and Claude are drawn here; a gym app shows its own icon as installed on the
// phone (HealthConnectPlugin.appIcons), or its initial while it is not. Names and marks belong to
// their owners. Part of this AGPL fork.
import { useEffect, useState } from 'react'

const GPT = 'M22.2819 9.8211a5.9847 5.9847 0 0 0-.5157-4.9108 6.0462 6.0462 0 0 0-6.5098-2.9A6.0651 6.0651 0 0 0 4.9807 4.1818a5.9847 5.9847 0 0 0-3.9977 2.9 6.0462 6.0462 0 0 0 .7427 7.0966 5.98 5.98 0 0 0 .511 4.9107 6.051 6.051 0 0 0 6.5146 2.9001A5.9847 5.9847 0 0 0 13.2599 24a6.0557 6.0557 0 0 0 5.7718-4.2058 5.9894 5.9894 0 0 0 3.9977-2.9001 6.0557 6.0557 0 0 0-.7475-7.0729zm-9.022 12.6081a4.4755 4.4755 0 0 1-2.8764-1.0408l.1419-.0804 4.7783-2.7582a.7948.7948 0 0 0 .3927-.6813v-6.7369l2.02 1.1686a.071.071 0 0 1 .038.052v5.5826a4.504 4.504 0 0 1-4.4945 4.4944zm-9.6607-4.1254a4.4708 4.4708 0 0 1-.5346-3.0137l.142.0852 4.783 2.7582a.7712.7712 0 0 0 .7806 0l5.8428-3.3685v2.3324a.0804.0804 0 0 1-.0332.0615L9.74 19.9502a4.4992 4.4992 0 0 1-6.1408-1.6464zM2.3408 7.8956a4.485 4.485 0 0 1 2.3655-1.9728V11.6a.7664.7664 0 0 0 .3879.6765l5.8144 3.3543-2.0201 1.1685a.0757.0757 0 0 1-.071 0l-4.8303-2.7865A4.504 4.504 0 0 1 2.3408 7.872zm16.5963 3.8558L13.1038 8.364 15.1192 7.2a.0757.0757 0 0 1 .071 0l4.8303 2.7913a4.4944 4.4944 0 0 1-.6765 8.1042v-5.6772a.79.79 0 0 0-.407-.667zm2.0107-3.0231l-.142-.0852-4.7735-2.7818a.7759.7759 0 0 0-.7854 0L9.409 9.2297V6.8974a.0662.0662 0 0 1 .0284-.0615l4.8303-2.7866a4.4992 4.4992 0 0 1 6.6802 4.66zM8.3065 12.863l-2.02-1.1638a.0804.0804 0 0 1-.038-.0567V6.0742a4.4992 4.4992 0 0 1 7.3757-3.4537l-.142.0805L8.704 5.459a.7948.7948 0 0 0-.3927.6813zm1.0976-2.3654l2.602-1.4998 2.6069 1.4998v2.9994l-2.5974 1.4997-2.6067-1.4997Z'
const RAYS = [[-90, 11], [-62, 10.6], [-33, 10.8], [-6, 11], [22, 10.4], [48, 10.8], [76, 10.2], [103, 11], [130, 10.4], [157, 10.6], [184, 11], [212, 10.4], [240, 11]]

/** 'chatgpt', 'gemini' or 'claude', for a white tile. */
export function AiMark({ id }) {
  if (id === 'chatgpt') return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={GPT} fill="#000" /></svg>
  if (id === 'gemini') return <svg viewBox="0 0 24 24" aria-hidden="true"><defs>
      <linearGradient id="fs-gem" x1="0" y1=".5" x2="1" y2=".45"><stop offset="0" stopColor="#FBBC05" /><stop offset=".3" stopColor="#34A853" /><stop offset=".5" stopColor="#3186FF" /><stop offset="1" stopColor="#3186FF" /></linearGradient>
      <linearGradient id="fs-gem2" x1=".5" y1="0" x2=".5" y2="1"><stop offset="0" stopColor="#FF4641" /><stop offset=".34" stopColor="#FF4641" stopOpacity="0" /><stop offset=".66" stopColor="#0EBC5F" stopOpacity="0" /><stop offset="1" stopColor="#0EBC5F" /></linearGradient></defs>
      {['fs-gem', 'fs-gem2'].map(g => <path key={g} d="M12 .2C13.9 6.600 17.400 10.100 23.800 12 17.400 13.900 13.900 17.400 12 23.800 10.100 17.400 6.600 13.900 .2 12 6.600 10.100 10.100 6.600 12 .2Z" fill={`url(#${g})`} />)}</svg>
  return <svg viewBox="0 0 24 24" aria-hidden="true"><g stroke="#D97757" strokeWidth="2.1" strokeLinecap="round">
      {RAYS.map(([a, r]) => <line key={a} x1="12" y1="12" x2={(12 + r * Math.cos(a * Math.PI / 180)).toFixed(2)} y2={(12 + r * Math.sin(a * Math.PI / 180)).toFixed(2)} />)}</g></svg>
}

let ICONS = null
/** The icons of the gym apps installed on this phone: { package: data URL }. Read once. */
export function useAppIcons(apps) {
  const [icons, set] = useState(ICONS || {})
  useEffect(() => {
    if (ICONS) return
    let live = true
    import('../lib/health-sync.js').then(m => m.appIcons(apps.map(a => a.android))).then(r => { ICONS = r || {}; if (live) set(ICONS) }).catch(() => {})
    return () => { live = false }
  }, [])   // eslint-disable-line react-hooks/exhaustive-deps
  return icons
}
export const AppLogo = ({ app, src }) => (src
  ? <img className="fs-applogo" src={src} alt="" />
  : <span className="fs-applogo" style={{ background: app.color || '#3A4256' }} aria-hidden="true">{app.name[0]}</span>)

// Where a workout is shared to, in the size of an action button.
export const InstagramMark = () => <svg viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.9" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="4.8" /><circle cx="12" cy="12" r="3.7" /><circle cx="16.7" cy="7.3" r=".6" fill="#fff" /></svg>
export const XMark = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.6 4h2.900l-6.300 7.200L21.600 20h-5.800l-4.500-5.900L6.100 20H3.200l6.700-7.700L2.800 4h5.900l4.100 5.400L17.600 4Zm-1 14.300h1.600L7.900 5.600H6.200l10.400 12.700Z" fill="#fff" /></svg>
export const WhatsAppMark = () => <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2a8.7 8.7 0 0 0-7.5 13.1L3.3 20.7l4.5-1.2A8.7 8.7 0 1 0 12 3.2Z" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" /><path d="M9 7.6c-.3-.6-.5-.6-.8-.6-.6 0-1.6.7-1.6 2.1 0 1.300 1 2.700 1.200 2.900.1.2 2 3.100 4.900 4.200 2.400.9 2.900.7 3.400.7.5-.1 1.700-.7 1.900-1.400.2-.7.2-1.200.1-1.300-.1-.2-.3-.2-.6-.4l-1.900-.9c-.3-.1-.5-.1-.7.2l-.8 1c-.2.2-.3.2-.6.1-.9-.4-2.400-1.300-3.400-3-.1-.3 0-.4.1-.6l.5-.6.300-.5v-.5Z" fill="#fff" /></svg>
