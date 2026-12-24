import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { minuteScale } from '../../utils/workHistory'
import { taskHref } from '../../utils/nodeHref'
import { duration } from './words'
import b from '../bulletin/Bulletin.module.css'
import s from './Analytics.module.css'

/** What was said beside what it took, a row a task, the furthest off first (ADR-0184). */
export default function Guess({ rows }) {
  const { t } = useTranslation()
  const { at, marks } = minuteScale(rows)
  const ticks = marks.map(m => <s key={m} style={{ left: `${at(m)}%` }} />)
  return (
    <div className={s.guesses}>
      <div className={s.scale} aria-hidden="true">
        <p><i className={s.said} />{t('analytics.guess.you')}<i className={s.took} />{t('analytics.guess.took')}</p>
        <div>{marks.map(m => <span key={m} style={{ left: `${at(m)}%` }}>{duration(m, t)}</span>)}</div>
      </div>
      <div className={s.guides} aria-hidden="true"><div>{ticks}</div></div>
      <ol>
        {rows.map(r => {
          const from = at(r.said), to = at(r.took), close = Math.abs(from - to) < 1.4
          return (
            <li key={r.id}>
              <Link to={taskHref(r)}>{r.title || t('analytics.untitled')}</Link>
              <span className={s.gauge} aria-hidden="true">
                {ticks}
                {close
                  ? <i className={s.both} style={{ left: `${(from + to) / 2}%` }} />
                  : (
                    <>
                      <u style={{ left: `${Math.min(from, to)}%`, width: `${Math.abs(from - to)}%` }} />
                      <i className={s.said} style={{ left: `${from}%` }} /><i className={s.took} style={{ left: `${to}%` }} />
                    </>
                  )}
              </span>
              <small><span className={b.sr}>{t('analytics.guess.you')} </span>{t('analytics.guess.pair', { said: duration(r.said, t), took: duration(r.took, t) })}</small>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
