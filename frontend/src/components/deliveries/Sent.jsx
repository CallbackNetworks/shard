import { Fragment } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { taskHref } from '../../utils/nodeHref'
import { DAY } from '../../utils/deliveryStanding'
import { clockOf, dateOf, eventName, outcomeOf } from './words'
import s from './Deliveries.module.css'

const midnight = ms => new Date(ms).setHours(0, 0, 0, 0)

/** What a delivery was about, in a few words. */
const subjectOf = row => row.payload?.task?.title || row.payload?.node?.title || row.payload?.project?.name || null

function Detail({ row, did, busy, onResend }) {
  const { t, i18n } = useTranslation()
  const failed = row.state !== 'ok' && row.state !== 'sending'
  const task = row.payload?.task?.id ? taskHref({ id: row.payload.task.id, project_id: row.payload.project?.id }) : null
  return (
    <div className={s.open}>
      <section>
        <h2>{t('deliveries.came')}</h2>
        {failed && <p>{[t('deliveries.stop', { why: t(`deliveries.why.${row.why}`) }), row.state !== 'cut' && t('deliveries.tried', { count: row.attempt }), row.state === 'again' && t('deliveries.soon')].filter(Boolean).join(i18n.language.startsWith('zh') ? '' : ' ')}</p>}
        {row.status_code || row.response_body
          ? <pre>{[row.status_code, row.response_body].filter(Boolean).join(' ')}</pre>
          : failed && row.state !== 'cut' && <p>{row.error || t('deliveries.nothing')}</p>}
        <div className={s.do}>
          {did && <p role="status">{t(did.s === 'no' ? 'deliveries.resentNo' : 'deliveries.resent')}</p>}
          {failed && <button type="button" aria-disabled={busy || undefined} onClick={busy ? undefined : () => onResend(row)}>{t(busy ? 'deliveries.trying' : row.state === 'again' ? 'deliveries.now1' : 'deliveries.resend')}</button>}
          {task && <Link to={task}>{t('deliveries.task')}</Link>}
        </div>
      </section>
      <section>
        <h2>{t('deliveries.sent')}</h2>
        <p>{t('deliveries.to', { url: row.request_url })}</p>
        <pre tabIndex={0}>{JSON.stringify(row.payload, null, 2)}</pre>
      </section>
    </div>
  )
}

/**
 * What was sent: every delivery of the last two weeks, newest first, a day at a time.
 * A row opens in place to what came back and what went out.
 */
export default function Sent({ title, rows, places, now, only, to, open, did, busy, more, fetching, loading, sure, onOnly, onTo, onOpen, onResend, onMore, onOld }) {
  const { t, i18n } = useTranslation()
  const names = new Map(places.map(p => [p.id, p.name]))
  let day = null
  return (
    <div className={s.log} data-tour="deliveries-log">
      <h1 tabIndex={-1} aria-live="polite">{title}</h1>
      <div className={s.pick} data-tour="deliveries-filters">
        <div role="group">
          {['all', 'missed', 'again'].map(key => <button key={key} type="button" aria-pressed={only === key} onClick={() => onOnly(key)}>{t(`deliveries.chip.${key}`)}</button>)}
        </div>
        <select aria-label={t('deliveries.where')} value={to} onChange={e => onTo(e.target.value)}>
          <option value="">{t('deliveries.where')}</option>
          {places.filter(p => p.kind !== 'mail').map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>
      {loading && !rows.length && <p className={s.day} role="status">{t('deliveries.loading')}</p>}
      {rows.map(row => {
        const at = Date.parse(row.created_at), back = Math.round((midnight(now) - midnight(at)) / DAY), first = back !== day
        day = back
        const failed = row.state !== 'ok' && row.state !== 'sending', on = open === row.id, subject = subjectOf(row)
        return (
          <Fragment key={row.id}>
            {first && <p className={s.day}>{back === 0 ? t('deliveries.today') : back === 1 ? t('deliveries.yday') : `${dateOf(at, i18n.language)}${t('deliveries.comma')}${new Date(at).toLocaleDateString(i18n.language, { weekday: 'short' })}`}</p>}
            <button type="button" className={`${s.row} ${failed ? s.f : ''} ${row.state === 'cut' ? s.c : ''}`} data-row={row.id} aria-expanded={on} onClick={() => onOpen(row.id)}>
              <time>{clockOf(at)}</time>
              <span>{subject ? <><b>{subject}</b>{t('deliveries.comma')}{eventName(row.event, t)}</> : <b>{eventName(row.event, t)}</b>}</span>
              <em>{to ? '' : names.get(row.integration_id) || t('deliveries.gone')}</em>
              <small>{outcomeOf(row, t)}</small>
            </button>
            {on && <Detail row={row} did={did?.id === row.id ? did : null} busy={busy === row.id} onResend={onResend} />}
          </Fragment>
        )
      })}
      <div className={s.old}>
        {more ? <button type="button" aria-disabled={fetching || undefined} onClick={fetching ? undefined : onMore}>{t(fetching ? 'deliveries.loading' : 'deliveries.more')}</button> : <span />}
        <span>
          {sure === 'ask' && <><span className={s.q}>{t('deliveries.oldSure')}</span><button type="button" data-old="yes" onClick={() => onOld('yes')}>{t('deliveries.oldYes')}</button><button type="button" data-old="no" onClick={() => onOld('no')}>{t('deliveries.oldNo')}</button></>}
          {(sure === 'done' || sure === 'failed') && <span tabIndex={-1} data-old="said" role="status">{t(sure === 'done' ? 'deliveries.oldDone' : 'deliveries.oldFailed')}</span>}
          {!sure && <button type="button" data-old="ask" onClick={() => onOld('ask')}>{t('deliveries.oldQ')}</button>}
        </span>
      </div>
    </div>
  )
}
