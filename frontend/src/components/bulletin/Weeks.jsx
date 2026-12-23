import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { agentShare } from '../../utils/bulletin'
import Third from './Third'
import s from './Bulletin.module.css'

/** How much of the finished work was the agents', over eight weeks. */
export default function Weeks({ finished }) {
  const { t, i18n } = useTranslation()
  const [day, setDay] = useState(null)
  const { days, agents } = finished
  const half = days.length / 2
  const share = agentShare(days.slice(half)), before = agentShare(days.slice(0, half))
  const top = Math.max(5, 5 * Math.ceil(Math.max(...days.flatMap(d => [d.you, d.agents])) / 5))
  const you = days.slice(half).reduce((n, d) => n + d.you, 0)
  const date = (d, long) => new Date(`${d.date}T12:00:00`).toLocaleDateString(i18n.language, long ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'short', day: 'numeric' })
  const said = day == null
    ? [before == null ? null : t('bulletin.weeks.before', { pct: before }), t('bulletin.weeks.key')].filter(Boolean).join(' ')
    : t('bulletin.weeks.day', { date: date(days[day], true), you: days[day].you, agents: days[day].agents })
  const move = e => {
    const step = { ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 }[e.key]
    if (!step) return
    e.preventDefault()
    setDay(d => Math.max(0, Math.min(days.length - 1, (d ?? days.length) + step)))
  }

  if (share == null) {
    return <div className={s.desk}><Third id="weeks" tag={t('bulletin.longView')} title={t('bulletin.weeks.none')} line={t('bulletin.weeks.noneLine')} /></div>
  }
  return (
    <>
      <div className={s.board}>
        <div className={s.big}>
          <div><strong>{share}<small>%</small></strong><p>{t('bulletin.weeks.of')}</p></div>
          <div>
            <div className={s.chart}>
              <span className={s.scale}>{t('bulletin.weeks.scale', { count: top })}</span>
              <div
                className={`${s.bars} ${day == null ? '' : s.reading}`} role="slider" tabIndex={0} aria-label={t('bulletin.weeks.chart')}
                aria-valuemin={1} aria-valuemax={days.length} aria-valuenow={(day ?? days.length - 1) + 1}
                aria-valuetext={day == null ? undefined : said} onKeyDown={move} onPointerLeave={() => setDay(null)}
                onPointerOver={e => { const c = e.target.closest('[data-day]'); if (c) setDay(+c.dataset.day) }}
                onPointerDown={e => { const c = e.target.closest('[data-day]'); if (c) setDay(+c.dataset.day) }}
              >
                {days.map((d, i) => (
                  <div key={d.date} data-day={i} className={i === day ? s.hi : undefined} style={{ '--n': i }}>
                    <i style={{ height: `${d.you / top * 100}%` }} /><i style={{ height: `${d.agents / top * 100}%` }} />
                  </div>
                ))}
              </div>
            </div>
            <div className={s.dates}>
              {[0, 14, 28, 42].map(i => <span key={i}>{date(days[i])}</span>)}<span>{t('scene.today')}</span>
            </div>
          </div>
        </div>
      </div>
      <div className={s.desk}>
        <Third id="weeks" tag={t('bulletin.longView')} title={share > 53 ? t('bulletin.weeks.agents') : share < 47 ? t('bulletin.weeks.you') : t('bulletin.weeks.even')} line={said} two />
        <section className={s.order} aria-label={t('bulletin.weeks.table')}>
          <header><span>{t('bulletin.weeks.table')}</span></header>
          <ol className={s.table}>
            {agents.slice(0, 4).map(a => <li key={a.name}><b>{a.name}</b><span /><em>{t('bulletin.tasks', { count: a.done })}</em></li>)}
            <li><b>{t('bulletin.hand.you')}</b><span /><em>{t('bulletin.tasks', { count: you })}</em></li>
          </ol>
        </section>
      </div>
    </>
  )
}
