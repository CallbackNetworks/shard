import { useMemo } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import useKeptScroll from '../../hooks/useKeptScroll'
import { STATUS_MAP } from '../../constants/theme'
import { taskHref } from '../../utils/nodeHref'
import { ARRIVED, SLICES } from '../../utils/commandCenter'
import { shortTitle, taskGroups } from '../../utils/overviewRows'
import FilterRow from './FilterRow'
import { reasonLabel, reasonTone } from './reasonLabel'
import b from '../bulletin/Bulletin.module.css'
import s from './Overview.module.css'

const ORDERS = ['project', 'owner', 'date']

/** How the work under a task stands, when that is not already what its row says. */
function subtaskNote(unit, t) {
  const { total, open, late, failed } = unit.subtasks
  if (!total) return null
  if (failed) return t('overview.subs.failed', { count: failed, total })
  if (late) return t('overview.subs.late', { count: late, total })
  if (open) return unit.open ? t('overview.subs.open', { count: open, total }) : t('overview.subs.still', { count: open })
  return t('overview.subs.done', { count: total })
}

/**
 * The list behind every number (ADR-0147, ADR-0183): each slice is made by the predicate
 * its count was made by, and shows that count before it is pressed.
 */
export default function TaskRows({ units, owners, only, by, now, onOnly, onBy, onNew }) {
  const { t, i18n } = useTranslation()
  const list = useKeptScroll()
  const groups = useMemo(
    () => taskGroups(units.filter(SLICES[only]), { by, ownerOf: u => owners[u.projectId] || t('overview.noOwner') }),
    [units, only, by, owners, t],
  )
  const day = iso => (iso ? new Date(iso).toLocaleDateString(i18n.language, { month: 'short', day: 'numeric' }) : '')
  const said = u => (u.reason ? reasonLabel(u, t, now) : STATUS_MAP[u.status] ? t(STATUS_MAP[u.status].labelKey) : u.status || '')
  return (
    <section className={s.board} ref={list}>
      <div className={s.top}>
        <h1 tabIndex={-1}>{t('overview.tasks')}</h1>
        <button type="button" className={s.link} onClick={onNew}>{t('overview.newTask')}</button>
      </div>
      <div className={s.bars}>
        <FilterRow label={t('overview.which')} chosen={only}>
          {Object.entries(SLICES).filter(([key]) => only === key || !ARRIVED.includes(key)).map(([key, test]) => {
            const count = units.filter(test).length
            return (
              <button key={key} type="button" data-only={key} aria-pressed={only === key} disabled={!count && only !== key} onClick={() => onOnly(only === key && ARRIVED.includes(key) ? 'all' : key)}>
                {t(`overview.slice.${key}`)}<span>{count}</span>
              </button>
            )
          })}
        </FilterRow>
        <FilterRow label={t('overview.order')} chosen={by}>
          {ORDERS.map(key => (
            <button key={key} type="button" data-by={key} aria-pressed={by === key} onClick={() => onBy(key)}>{t(`overview.by.${key}`)}</button>
          ))}
        </FilterRow>
      </div>
      {!groups.length && <p className={s.rest}>{t('overview.nothing')}</p>}
      {groups.map(group => (
        <div key={group.key}>
          {group.name && <h2>{group.name} <span>{group.units.length}</span></h2>}
          {group.units.map(u => {
            const notes = [u.nested && u.held_in && t('overview.heldIn', { name: u.held_in.title }), subtaskNote(u, t)].filter(Boolean)
            return (
              <Link key={u.id} className={`${s.task} ${u.status === 'done' ? s.finished : ''} ${by === 'project' ? '' : s.apart}`} to={taskHref(u)} data-row>
                <b>{shortTitle(u)}{notes.map(words => <em key={words}><span className={b.sr}>{t('scene.comma')}</span>{words}</em>)}</b>
                <small>{by === 'project' ? u.assignee || u.assigned_agent_name || '' : u.projectName}</small>
                <time dateTime={u.due_date || undefined}>{day(u.due_date)}</time>
                <span className={u.reason ? s[reasonTone(u.reason)] : undefined}>{said(u)}</span>
              </Link>
            )
          })}
        </div>
      ))}
    </section>
  )
}
