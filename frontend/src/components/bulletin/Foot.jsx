import { useTranslation } from 'react-i18next'
import s from './Bulletin.module.css'

/** The still bar along the bottom of a desk: the time, then whatever the page puts there. */
export default function Foot({ now, children }) {
  const { i18n } = useTranslation()
  return (
    <footer className={s.foot}>
      <p className={s.clock}>
        <time>{now.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
        <small>{now.toLocaleDateString(i18n.language, { weekday: 'short' })}</small>
      </p>
      {children && <div className={s.due}>{children}</div>}
    </footer>
  )
}
