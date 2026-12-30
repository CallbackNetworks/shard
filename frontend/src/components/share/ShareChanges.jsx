import { Fragment, useEffect, useMemo, useRef, useState } from 'react'
import { dateOf, readerDay } from '../../utils/readerDay'
import { isOverdue, daysLate } from '../../utils/overdue'
import useLoad from '../../hooks/useLoad'
import { changeDays, cutTo, daysFor, goOn, tasksOnLink } from '../../utils/shareChanges'
import TaskDetails, { hasDetails, statusWord } from './TaskDetails'
import { useShareT } from './shareLang'
import s from './ShareChanges.module.css'

function kindWord(kind, t) {
  switch (kind) {
    case 'done': return t('share.changes.done')
    case 'failed': return t('share.changes.failed')
    case 'in_progress': return t('share.changes.started')
    case 'todo': return t('share.changes.reopened')
    case 'created': return t('share.changes.created')
    default: return t('share.changes.commented')
  }
}

function dayWord(day, t, lang) {
  const ago = readerDay(Date.now()) - day
  if (ago === 0) return t('share.changes.today')
  if (ago === 1) return t('share.changes.yesterday')
  return dateOf(day, lang)
}

/** What presses on a task, and what it is marked with. */
function marksOf(task, t) {
  return [
    isOverdue(task) && <span className={s.late}>{t('share.work.lateBy', { count: daysLate(task) })}</span>,
    task.priority === 'high' && t('share.project.priorityHigh'),
    ...(task.labels || []).map(l => l.name),
  ].filter(Boolean)
}

function Row({ item, name, found, share, open, onToggle }) {
  const { t } = useShareT()
  const line = <><span>{item.title}</span>{name && <small>{name}</small>}</>
  const { task, parent } = found || {}
  const marks = task ? marksOf(task, t) : []
  const guest = !!share.enabled && !parent
  const waits = task?.due_date && !['done', 'failed'].includes(task.status)
  // How it stands now is said with the rest and is not worth a press by itself.
  if (!task || !(guest || parent || waits || marks.length || hasDetails(task))) return <li><div className={s.row}>{line}</div></li>
  const same = task.status === item.kind || (item.kind === 'created' && task.status === 'todo')
  const said = [!same && t('share.changes.now', { status: statusWord(task.status, t) }), ...marks].filter(Boolean)
  // The line ends after a comma and not inside a mark.
  const comma = t('scene.comma'), sign = comma.trimEnd(), gap = comma.slice(sign.length)
  const lead = [
    said.length > 0 && said.map((mark, i) => <Fragment key={i}><span className={s.mark}>{mark}{i < said.length - 1 && sign}</span>{i < said.length - 1 && gap}</Fragment>),
    parent && t('share.changes.partOf', { title: parent.title }),
  ].filter(Boolean)
  return (
    <li>
      <button type="button" className={s.row} aria-expanded={open} onClick={onToggle}>{line}</button>
      {open && (
        <TaskDetails task={task} share={{ ...share, projectId: item.project_id, enabled: guest }} lead={lead} />
      )}
    </li>
  )
}

function Group({ kind, items, names, part, tasks, share, isOpen, toggle, close }) {
  const { t } = useShareT()
  const [all, setAll] = useState(false)
  // Nor is an open row put away behind the number, where more of its kind have come in.
  const cut = cutTo(items), few = items.slice(0, Math.max(cut.length, items.findLastIndex(e => isOpen(e.id)) + 1))
  const shown = all ? items : few
  const press = () => {
    if (all) close(items.slice(cut.length).map(e => e.id))
    setAll(!all)
  }
  return (
    <div className={s.group} data-kind={kind} data-alone={names ? undefined : ''}>
      <dt>{kindWord(kind, t)}</dt>
      <dd>
        <ul>
          {shown.map(e => <Row key={e.id} item={e} name={names?.get(e.project_id)} found={tasks.get(e.id)} share={share} open={isOpen(e.id)} onToggle={() => toggle(e.id)} />)}
        </ul>
        {(all ? cut : few).length < items.length && <button type="button" aria-expanded={all} onClick={press}>{all ? t('share.changes.less') : part ? t('share.changes.unnumbered') : t('share.changes.others', { count: items.length - few.length })}</button>}
      </dd>
    </div>
  )
}

/**
 * What became of the work lately (ADR-0198): by day, what was finished, what failed, what
 * was begun and what is new, each by its name. No picture: when it was busy is the strip of
 * days in Analytics. A row opens in place, to what the link says about its task. Which are
 * open is the page's to keep (`opened`, as `day/task`: a task is a row on every day that moved
 * it), since a resize takes this list out of a panel and puts it into the page. `aim`
 * is a day the reader asked for elsewhere, `{ day, going }`: the list goes there once, the
 * way `going` says, and goes on showing it, with the way back (`onBack(day)`). The page keeps
 * that too. Where the list was cut,
 * `onEarlier(day)` brings one that goes further back than that day (ADR-0201).
 */
export default function ShareChanges({ changes, projects, token, guestNotesEnabled, opened, setOpened, aim = null, setAim, onBack, onEarlier }) {
  const { t, lang } = useShareT()
  const [screens, setScreens] = useState(1)
  // The page reads its data again every half minute, and what is new can move any row. The
  // list stands still while a row is open or the keyboard is in it, and takes the news with
  // the first render after that: the page has one a minute at least.
  const [told, setTold] = useState(changes)
  const days = changeDays(told)
  // A day with an open row is shown wherever the list is laid out anew, as after a resize.
  const read = days.findLastIndex(d => d.groups.some(g => g.items.some(e => opened.has(`${d.day}/${e.id}`))))
  const at = aim ? days.findIndex(d => d.day === aim.day) : -1
  // A screen more than the day asked for, so that it can stand at the top of one.
  const after = at < 0 ? 0 : at + daysFor(days.slice(at), 2)
  const shown = Math.max(daysFor(days, screens), read + 1, after), all = shown === days.length
  const tasks = useMemo(() => tasksOnLink(projects), [projects])
  const share = { token, enabled: guestNotesEnabled }
  const toggle = key => setOpened(was => {
    const next = new Set(was)
    if (!next.delete(key)) next.add(key)
    return next
  })
  const names = projects.length > 1 ? new Map(projects.map(p => [p.id, p.name])) : null
  // Closing a long list pulls the button up, perhaps past the top of the screen.
  // Opening more puts the reader at the first day of it, where the button was.
  const root = useRef(null), more = useRef(null), pressed = useRef(null)
  useEffect(() => {
    if (pressed.current === 'less') more.current?.scrollIntoView?.({ block: 'nearest' })
    else if (pressed.current != null) root.current?.querySelectorAll('h3')[pressed.current]?.focus({ preventScroll: true })
    pressed.current = null
  }, [screens])
  const close = keys => setOpened(was => new Set([...was].filter(key => !keys.includes(key))))
  // eslint-disable-next-line react-hooks/exhaustive-deps -- asked after every render on purpose
  useEffect(() => {
    if (told !== changes && read < 0 && !root.current?.contains(document.activeElement)) setTold(changes)
  })
  // Past what is shown, which an open row or a day that was asked for may have led to.
  const further = list => {
    let next = screens + 1
    while (daysFor(list, next) <= shown && daysFor(list, next) < list.length) next += 1
    return next
  }
  const load = useLoad()
  const waits = { loading: t('share.loading'), failed: t('share.changes.failedLoad') }[load.state]
  const earlier = got => {
    const longer = goOn(told, got), list = changeDays(longer)
    // Unless the reader went elsewhere meanwhile, to write or to ask. Some browsers give a
    // pressed button no focus. All it brought may be the rest of the last day.
    if ([more.current, document.body].includes(document.activeElement)) pressed.current = Math.min(shown, list.length - 1)
    setTold(longer)
    setScreens(further(list))
  }
  const press = () => {
    if (all && told.cut) return load.run(() => onEarlier(told.events.at(-1).day), earlier)
    pressed.current = all ? 'less' : shown
    if (all) {
      setOpened(new Set())
      if (aim) setAim(null)
    }
    setScreens(all ? 1 : further(days))
  }
  useEffect(() => {
    if (!aim?.going) return
    // It may be a day the list has not been told of yet.
    if (told !== changes) return setTold(changes)
    setAim({ day: aim.day })
    // What was asked for at the end of the list would put the reader there.
    load.drop()
    const day = root.current.querySelector(`[data-day='${aim.day}']`)
    if (!day) return
    day.querySelector('h3').focus({ preventScroll: true })
    day.scrollIntoView?.({ block: 'start', behavior: aim.going })
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `load` only sets its own state
  }, [aim, setAim, told, changes])
  return (
    <div ref={root} className={s.changes}>
      {days.slice(0, shown).map(d => (
        <section key={d.day} data-day={`${d.day}`} data-came={d.day === aim?.day || undefined}>
          <div className={s.day}>
            <h3 tabIndex={-1}>{dayWord(d.day, t, lang)}</h3>
            {d.day === aim?.day && onBack && <button type="button" onClick={() => onBack(d.day)}>{t('share.changes.back')}</button>}
          </div>
          <dl>{d.groups.map(g => <Group key={g.kind} kind={g.kind} items={g.items} names={names} part={d.part} tasks={tasks} share={share} isOpen={id => opened.has(`${d.day}/${id}`)} toggle={id => toggle(`${d.day}/${id}`)} close={ids => close(ids.map(id => `${d.day}/${id}`))} />)}</dl>
        </section>
      ))}
      {(told.cut || daysFor(days, 1) < days.length) && <button ref={more} type="button" aria-expanded={shown > daysFor(days, 1)} onClick={press}>{waits || (all && !told.cut ? t('share.changes.less') : t('share.changes.more'))}</button>}
      <span className="kt-sr-only" role="status">{waits}</span>
    </div>
  )
}
