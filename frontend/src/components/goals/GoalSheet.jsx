import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { deleteGoal, getGoalWork, getProjects, saveGoal, search } from '../../api/client'
import { qk } from '../../api/queryKeys'
import { longDate } from './words'
import s from './Goals.module.css'

const NONE = []
const dayOf = iso => (iso ? iso.slice(0, 10) : '')
const sameIds = (a, b) => a.length === b.length && a.every((x, i) => x.id === b[i].id)

/**
 * The one place a goal is written (ADR-0181): what should be true, by when, and what
 * work it keeps score from.
 *
 * Nothing is written until Save, so attaching and removing work can be tried and left.
 * It is a dialog over the whole app: the page behind is inert, Tab stays inside, Escape
 * closes it, and pressing the page behind closes it too unless something would be lost.
 */
export default function GoalSheet({ goal, want, onClose, onSaved }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const box = useRef(null), nameRef = useRef(null), dateRef = useRef(null), findRef = useRef(null), attachRef = useRef(null), saveRef = useRef(null)
  const { data: kept = NONE, isSuccess, isError: lost, refetch } = useQuery({
    queryKey: qk.goalWork(goal?.id), queryFn: () => getGoalWork(goal.id), enabled: !!goal, staleTime: 0,
  })
  const { data: projects = NONE } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })

  const [name, setName] = useState(goal?.title || '')
  const [date, setDate] = useState(dayOf(goal?.target_date))
  const [work, setWork] = useState(null)
  const [finding, setFinding] = useState(want === 'attach')
  const [query, setQuery] = useState('')
  const [wrong, setWrong] = useState('')
  const [said, setSaid] = useState('')
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [warned, setWarned] = useState(false)
  const list = work ?? kept
  // Until the work it already holds is known, nothing here may be changed or saved: a
  // list edited while empty would be saved as "remove everything that was attached".
  const ready = !goal || isSuccess
  const changed = name !== (goal?.title || '') || date !== dayOf(goal?.target_date) || !sameIds(list, kept)

  const { data: found } = useQuery({
    queryKey: qk.goalFind(query), queryFn: () => search(query), enabled: finding && query.trim().length > 1, staleTime: 30000,
  })
  const options = useMemo(() => {
    const q = query.trim().toLowerCase(), taken = new Set(list.map(w => w.id))
    const fromProjects = projects.filter(p => p.status !== 'archived' && p.name.toLowerCase().includes(q)).map(p => ({ id: p.id, title: p.name, type: 'project', size: p.total_tasks }))
    const fromTasks = q.length > 1 ? (found?.tasks || []).map(task => ({ id: task.id, title: task.title, type: task.type || 'task' })) : []
    return [...fromProjects, ...fromTasks].filter(o => !taken.has(o.id) && o.id !== goal?.id).slice(0, 12)
  }, [projects, found, query, list, goal])

  // Over the whole app: nothing behind it can be reached while it is open.
  useEffect(() => {
    const root = document.getElementById('root'), before = document.activeElement
    if (root) root.inert = true
    return () => { if (root) root.inert = false; before?.isConnected && before.focus?.() }
  }, [])
  useEffect(() => { (want === 'date' ? dateRef : want === 'attach' ? findRef : nameRef).current?.focus() }, [want])
  useEffect(() => { if (finding) findRef.current?.focus() }, [finding])
  useEffect(() => {
    if (!finding) return undefined
    const id = setTimeout(() => setSaid(options.length ? t('goals.sheet.found', { count: options.length }) : t('goals.sheet.none')), 500)
    return () => clearTimeout(id)
  }, [finding, options.length, t])

  // Leaving by accident must not lose what was written. Pressing the page behind never
  // discards a change; Escape first closes the search, then warns, and only then leaves.
  const warn = () => { setWrong(t('goals.sheet.unsaved')); setWarned(true); saveRef.current?.focus() }
  const leave = () => { if (changed) warn(); else onClose() }
  const escape = () => {
    if (finding) { setFinding(false); setQuery(''); setTimeout(() => attachRef.current?.focus(), 0); return }
    if (changed && !warned) warn(); else onClose()
  }
  const keys = e => {
    if (e.key !== 'Tab') return
    const all = [...box.current.querySelectorAll('button, input, textarea, [tabindex="0"]')], i = all.indexOf(document.activeElement)
    if (e.shiftKey && i <= 0) { e.preventDefault(); all[all.length - 1].focus() } else if (!e.shiftKey && i === all.length - 1) { e.preventDefault(); all[0].focus() }
  }
  // Escape is heard on the document: focus can be anywhere, or nowhere, and it still works.
  const onEscape = useRef(escape)
  onEscape.current = escape
  useEffect(() => {
    const hear = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); onEscape.current() } }
    document.addEventListener('keydown', hear, true)
    return () => document.removeEventListener('keydown', hear, true)
  }, [])

  const attach = option => {
    setWork([...list, option])
    setFinding(false)
    setQuery('')
    setSaid(t('goals.sheet.attached', { name: option.title }))
    setTimeout(() => attachRef.current?.focus(), 0)
  }
  const remove = item => {
    setWork(list.filter(w => w.id !== item.id))
    setSaid(t('goals.sheet.removed', { name: item.title }))
    setTimeout(() => attachRef.current?.focus(), 0)
  }
  const save = async status => {
    const title = name.trim()
    if (!title) { setWrong(t('goals.sheet.needName')); nameRef.current?.focus(); return }
    const was = new Set(kept.map(w => w.id)), now = new Set(list.map(w => w.id))
    setBusy(true)
    try {
      const node = await saveGoal({
        id: goal?.id, title, status, target_date: date ? `${date}T00:00:00Z` : null,
        attach: list.filter(w => !was.has(w.id)).map(w => w.id), detach: kept.filter(w => !now.has(w.id)).map(w => w.id),
      })
      onSaved(node.id)
    } catch (err) {
      setWrong(err?.response?.data?.detail?.toString?.() || t('goals.sheet.failed'))
      setBusy(false)
    }
  }
  const destroy = async () => {
    if (!sure) { setSure(true); setWrong(t('goals.sheet.sure')); return }
    setBusy(true)
    try { await deleteGoal(goal.id); onSaved(null, goal.title) } catch { setWrong(t('goals.sheet.failed')); setBusy(false) }
  }

  const open = !goal || goal.status === 'active'
  return createPortal(
    <>
      <div className={s.veil} onMouseDown={e => e.preventDefault()} onClick={leave} />
      <aside className={s.sheet} role="dialog" aria-modal="true" aria-label={goal ? t('goals.sheet.edit') : t('goals.sheet.new')} ref={box} onKeyDown={keys}>
        <header>
          <span>{goal ? t('goals.sheet.edit') : t('goals.sheet.new')}</span>
          <button type="button" onClick={onClose}>{t('goals.sheet.close')}</button>
        </header>
        <label>
          {t('goals.sheet.name')}
          <textarea ref={nameRef} rows={2} value={name} aria-invalid={wrong === t('goals.sheet.needName') || undefined} onChange={e => { setName(e.target.value); setWrong(''); setWarned(false) }} />
        </label>
        <p className={s.wrong} role="alert">{wrong}</p>
        <p className={s.sr} role="status">{said}</p>
        <label>
          {t('goals.sheet.date')}<br />
          <span className={s.date}>
            <b>{date ? longDate(Date.parse(`${date}T00:00:00Z`), lang) : t('goals.sheet.noDate')}</b>
            <input ref={dateRef} type="date" value={date} onChange={e => setDate(e.target.value)} />
          </span>
        </label>
        <h3>{t('goals.sheet.work')}</h3>
        {!ready && !lost && <p className={s.hint} role="status">{t('loading')}</p>}
        {lost && <p className={s.hint}>{t('goals.sheet.workLost')} <button type="button" className={s.link} onClick={() => refetch()}>{t('goals.retry')}</button></p>}
        {ready && !list.length && <p className={s.hint}>{t('goals.sheet.workNone')}</p>}
        {list.map(item => (
          <div key={item.id} className={s.work}>
            <span>{item.title}<small>{item.type}</small></span>
            <button type="button" aria-label={t('goals.sheet.removeOne', { name: item.title })} onClick={() => remove(item)}>{t('goals.sheet.remove')}</button>
          </div>
        ))}
        {!ready ? null : finding ? (
          <>
            <label>
              {t('goals.sheet.find')}
              <input ref={findRef} type="search" autoComplete="off" value={query} onChange={e => setQuery(e.target.value)} />
            </label>
            {options.map(option => (
              <div key={option.id} className={s.work}>
                <span>{option.title}<small>{option.type}</small></span>
                <button type="button" aria-label={t('goals.sheet.attachOne', { name: option.title })} onClick={() => attach(option)}>{t('goals.sheet.attachIt')}</button>
              </div>
            ))}
            {!options.length && <p className={s.hint}>{t('goals.sheet.none')}</p>}
          </>
        ) : (
          <button type="button" className={s.link} ref={attachRef} onClick={() => setFinding(true)}>{t('goals.sheet.attach')}</button>
        )}
        <div className={s.go}>
          <button type="button" className={s.save} ref={saveRef} disabled={busy || !ready} onClick={() => save()}>{busy ? t('goals.did.saving') : goal ? t('goals.sheet.save') : t('goals.sheet.create')}</button>
          {goal && open && <button type="button" className={s.link} disabled={busy || !ready} onClick={() => save('completed')}>{t('goals.act.reached')}</button>}
          {goal && open && <button type="button" className={s.link} disabled={busy || !ready} onClick={() => save('cancelled')}>{t('goals.act.drop')}</button>}
          {goal && !open && <button type="button" className={s.link} disabled={busy || !ready} onClick={() => save('active')}>{t('goals.act.reopen')}</button>}
        </div>
        {goal && <button type="button" className={s.gone} disabled={busy} onClick={destroy}>{sure ? t('goals.sheet.sure') : t('goals.sheet.delete')}</button>}
      </aside>
    </>,
    document.body,
  )
}
