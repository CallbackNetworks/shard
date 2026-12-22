import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import MarkdownPreview from '../MarkdownPreview'
import { decisionGist } from '../../utils/decisionLanes'
import s from './DecisionAsk.module.css'

/**
 * One open question at a time (ADR-0176).
 *
 * The queue was a column of cards, each with two buttons, and sixty-eight of them ask
 * nothing in particular. This asks one: what it is, why it came up, what is proposed,
 * and the three answers there are. "Later" only moves on; it is not recorded.
 */
export default function DecisionAsk({ queue, projectMap, onAnswer, said, children }) {
  const { t } = useTranslation()
  const [skipped, setSkipped] = useState([])
  const [reading, setReading] = useState(null)

  const waiting = queue.filter(d => !skipped.includes(d.id))
  const current = waiting[0] || queue[0] || null
  const { why, what } = decisionGist(current?.description)
  const later = () => setSkipped(prev => (waiting.length > 1 ? [...prev, current.id] : []))
  const open = reading === current?.id

  return (
    <section className={s.ask} aria-label={t('decisions.pendingQueue')}>
      <div className={s.top}>
        <p className={s.count} aria-live="polite">
          <b>{t('decisions.waiting', { count: queue.length })}</b>
          {current && <span>{projectMap[current.project_id]}</span>}
          {said}
        </p>
        <div className={s.pageActions}>{children}</div>
      </div>
      {current ? (
        <div key={current.id} className={s.question}>
          <h1 className={current.name.length > 44 ? s.long : undefined}>{current.name}</h1>
          <div className={s.foot}>
            <div className={s.gist}>
              {open ? <MarkdownPreview content={current.description} /> : (
                <>
                  <p className={s.why}>{why || t('decisions.noReason')}</p>
                  {what && <p>{what}</p>}
                </>
              )}
              {current.description && (
                <button type="button" onClick={() => setReading(open ? null : current.id)}>
                  {t(open ? 'decisions.readLess' : 'decisions.readAll')}
                </button>
              )}
            </div>
            <div className={s.answers}>
              {queue.length > 1 && <button type="button" onClick={later}>{t('decisions.later')}</button>}
              <button type="button" onClick={() => onAnswer(current, 'deprecated')}>{t('decisions.reject')}</button>
              <button type="button" data-primary onClick={() => onAnswer(current, 'accepted')}>{t('decisions.accept')}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className={s.question}><h1>{t('decisions.noPendingQueue')}</h1></div>
      )}
    </section>
  )
}
