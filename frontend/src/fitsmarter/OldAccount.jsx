// FitSmarter: a small link at the end of Settings → Cloud & AI (it was on Compete live).
import { useEffect, useState } from 'react'
import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.js'
import { Button } from '../components/ui.jsx'
import './fitsmarter.css'

const toast = m => { try { useUI.getState().toast?.(m, { ms: 5000 }) } catch { /* no toast here */ } }

/** The old Compete (groups, feed) kept an account; who had one can still download or delete it. */
export default function OldAccount() {
  const open = () => useUI.getState().openSheet(close => <OldAccountSheet close={close} />)
  return <button type="button" className="fs-live-old" onClick={open}>{t('Old Compete account')}</button>
}
function OldAccountSheet({ close }) {
  const [st, setSt] = useState({ loading: true })
  useEffect(() => {
    let off
    ;(async () => {
      const c = await import('./compete.js')
      off = await c.watchUser(async user => {
        if (!user) { setSt({ user: null }); return }
        const groups = await new Promise(res => { let o; c.watchGroups(user.uid, gs => { res(gs); o?.() }).then(f => { o = f }) })
        setSt({ user, groups, c })
      })
    })().catch(() => setSt({ user: null }))
    return () => off?.()
  }, [])
  const old = async () => import('./Compete.jsx')
  return <div className="fs-sheet">
    <h2>{t('Old Compete account')}</h2>
    {st.loading ? <p className="fs-muted">{t('Loading…')}</p> : !st.user ? <p className="fs-muted">{t('You have no old Compete account on this phone.')}</p> : <>
      <p className="fs-muted">{t('Groups and the feed are gone. You can still download or delete what you shared there.')}</p>
      <Button onClick={async () => { try { (await old()).download(await st.c.exportMine(st.user, st.groups), 'fitsmarter-friends-data.json') } catch { toast(t('Could not download. Try again.')) } }}>{t('Download my data')}</Button>
      <Button className="fs-danger" onClick={async () => { close(); (await old()).deleteSheet(st.user, st.groups) }}>{t('Delete my account')}</Button>
    </>}
  </div>
}
