import { useEffect, useRef, useState } from 'react'
import { t } from '../lib/i18n.js'
import { getChannel } from '../lib/channel.js'
import { TIP_URL, giveTip, loadTips, tipWay } from '../lib/tips.js'
import { useUI } from '../store/useUI.js'
import { Row, Section } from './ui.jsx'

/** Settings → About: tips (lib/tips.js). Nothing at all until the store has answered with prices.
 *  `bare`: only the rows, for the tour's screen, which has the words itself. */
export default function TipsSection({ bare = false }) {
  const [way, setWay] = useState(null)
  const [tips, setTips] = useState([])
  const busy = useRef(false)
  useEffect(() => {
    let live = true
    getChannel().then(async channel => {
      const w = tipWay(channel)
      const list = w === 'store' ? await loadTips() : []
      if (live) { setTips(list); setWay(w) }
    }).catch(() => {})
    return () => { live = false }
  }, [])

  const give = async id => {
    if (busy.current) return
    busy.current = true
    const status = await giveTip(id)
    busy.current = false
    const toast = useUI.getState().toast
    if (status === 'done') toast(t('Thank you for your tip!'))
    else if (status === 'pending') toast(t('Your tip is waiting for approval.'))
    else if (status === 'failed') toast(t('The tip didn’t go through. Try again later.'))
  }

  if (way !== 'link' && !tips.length) return null
  return <Section title={bare ? undefined : t('Support FitSmarter')} footer={bare ? undefined : t('A tip helps keep FitSmarter going. It unlocks nothing, and you can give one whenever you like.')}>
    {way === 'link'
      ? <Row icon="heart" iconTint="var(--pink)" title={t('Leave a tip')} accessory="chevron" onClick={() => window.open(TIP_URL, '_blank', 'noopener')} />
      : tips.map(x => <Row key={x.id} icon="heart" iconTint="var(--pink)" title={t(x.label)} value={x.price} accessory="chevron" onClick={() => give(x.id)} />)}
  </Section>
}
