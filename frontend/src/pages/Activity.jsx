import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useQuery } from '@tanstack/react-query'
import { getBulletin, getProjects } from '../api/client'
import { qk } from '../api/queryKeys'
import useRidge, { landFor, useWarmLands } from '../scene/useRidge'
import { dueToday, shorten } from '../utils/bulletin'
import { taskHref } from '../utils/nodeHref'
import { refreshInterval, useUiPrefs } from '../utils/uiPrefs'
import { sinceWords } from '../components/bulletin/words'
import Headlines from '../components/bulletin/Headlines'
import Night from '../components/bulletin/Night'
import Weeks from '../components/bulletin/Weeks'
import Log from '../components/bulletin/Log'
import Third from '../components/bulletin/Third'
import s from '../components/bulletin/Bulletin.module.css'

const SEGMENTS = ['headlines', 'night', 'weeks', 'log']
// Where the camera stands: close on one project's mountain, or back from all of them.
// On a phone the picture is the top 400px and the words start at 250: the mountain
// stands whole in between.
const NEAR = { at: 0.5, zoom: 2, most: 3.2, foot: 0.56, top: 104, phone: { at: 0.5, zoom: 1, most: 2.6, foot: 0.54, top: 104 } }
const FAR = { wide: true, zoom: 1.15, foot: 0.72 }
const NONE = []

function segmentName(key, t, narrow) {
  if (narrow) {
    if (key === 'night') return t('bulletin.short.night')
    if (key === 'weeks') return t('bulletin.short.weeks')
    if (key === 'log') return t('bulletin.short.log')
  }
  switch (key) {
    case 'night': return t('bulletin.seg.night')
    case 'weeks': return t('bulletin.seg.weeks')
    case 'log': return t('bulletin.seg.log')
    default: return t('bulletin.seg.headlines')
  }
}

function useNow() {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 20000)
    return () => clearInterval(id)
  }, [])
  return now
}

/**
 * What happened while you were away, told as a news bulletin (ADR-0179).
 *
 * Four angles on one answer from the server, each with a question of its own: what
 * changed and what needs me, who was on what and when, who does the work over weeks, and
 * the log itself. The footage behind the headlines is the project's own mountain.
 */
export default function Activity() {
  const { t, i18n } = useTranslation()
  const prefs = useUiPrefs()
  const [params, setParams] = useSearchParams()
  const segment = SEGMENTS.includes(params.get('view')) ? params.get('view') : 'headlines'
  const go = useCallback(key => setParams(prev => {
    const next = new URLSearchParams(prev)
    if (key === 'headlines') next.delete('view'); else next.set('view', key)
    return next
  }, { replace: true }), [setParams])
  const toLog = useCallback(() => go('log'), [go])

  const { data, isError, refetch } = useQuery({
    queryKey: qk.bulletin(), queryFn: getBulletin, refetchInterval: refreshInterval(60000, prefs), staleTime: 30000,
  })
  const { data: all = NONE } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })
  const projects = useMemo(() => all.filter(p => p.status === 'active'), [all])
  const now = useNow()
  const [selected, setSelected] = useState(null)

  // How much room there is decides how much of a busy night the running order holds.
  const root = useRef(null)
  const [height, setHeight] = useState(900)
  const [narrow, setNarrow] = useState(false)
  useEffect(() => {
    const measure = () => { setHeight(root.current?.clientHeight || window.innerHeight); setNarrow(window.innerWidth <= 900) }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [])
  const room = Math.max(8, Math.floor((height - 420) / 36))

  const [shot, setShot] = useState(null)
  // The canvas is the stage's own and must not be remounted, so a new shot restarts the
  // slow push by swapping between two names for the same movement.
  const beat = useRef({ shot: null, odd: false })
  if (beat.current.shot !== shot) beat.current = { shot, odd: !beat.current.odd }
  // Each story is filmed at its own project's mountain, alone: in the full range the ones
  // in front stand in the way. A project with nothing late has none, and gets the range.
  const standing = useMemo(() => new Set(landFor(projects).land.rows.map(r => r.id)), [projects])
  const near = standing.has(shot)
  const { host, svg, tags, ready, current } = useRidge({ projects, only: near ? shot : null, mode: 'bare', look: near ? NEAR : FAR, wide: true })
  const others = useMemo(() => [...new Set((data?.stories || []).map(x => x.project_id))].filter(id => standing.has(id)).slice(0, 8), [data, standing])
  useWarmLands(projects, others, ready)

  const since = sinceWords(data, t, i18n.language, now)
  const quiet = data && !data.stories.length
  const footage = segment === 'headlines' || quiet
  const due = useMemo(() => dueToday(projects, now), [projects, now])

  return (
    <div className={s.scene} data-scene-root ref={root} data-segment={segment}>
      <div className={`${s.canvas} ${footage && current ? '' : s.away}`} aria-hidden="true">
        <div className={beat.current.odd ? s.pushAgain : s.push}><div ref={host} className={s.host} /></div>
      </div>
      <svg ref={svg} style={{ display: 'none' }} /><div ref={tags} hidden />
      <div className={`${s.shade} ${footage ? '' : s.studio}`} />

      <nav className={s.tabs} aria-label={t('bulletin.angles')} data-tour="bulletin-tabs">
        {SEGMENTS.map(key => (
          <button key={key} type="button" aria-current={segment === key ? 'page' : undefined} onClick={() => go(key)}>{segmentName(key, t, narrow)}</button>
        ))}
        <span>{segment === 'weeks' ? t('bulletin.eightWeeks') : since}</span>
      </nav>

      {!data && !isError && <p className={s.sr} role="status">{t('loading')}</p>}
      {isError && !data && (
        <div className={s.desk}>
          <Third id="error" tag={t('bulletin.noAnswer')} title={t('bulletin.error')} line={<button type="button" onClick={() => refetch()}>{t('bulletin.retry')}</button>} />
        </div>
      )}
      {data && segment === 'log' && <Log data={data} projects={projects} sinceWords={since} />}
      {data && segment === 'weeks' && <Weeks finished={data.finished} />}
      {quiet && (segment === 'headlines' || segment === 'night') && (
        <div className={s.desk}>
          <Third id="quiet" tag={t('bulletin.quiet')} title={t('bulletin.quietTitle')} line={due.length ? t('bulletin.quietDue', { count: due.length }) : t('bulletin.quietLine')} />
        </div>
      )}
      {data && !quiet && segment === 'headlines' && (
        <Headlines stories={data.stories} room={room} selected={selected} onSelect={setSelected} onCut={setShot} onLog={toLog} />
      )}
      {data && !quiet && segment === 'night' && <Night data={data} room={room} height={height - 84 - 350} />}

      <footer className={s.foot}>
        <p className={s.clock}>
          <time>{now.toLocaleTimeString(i18n.language, { hour: '2-digit', minute: '2-digit', hour12: false })}</time>
          <small>{now.toLocaleDateString(i18n.language, { weekday: 'short' })}</small>
        </p>
        <div className={s.due}>
          <b>{due.length ? t('bulletin.dueToday') : t('bulletin.nothingDue')}</b>
          {due.slice(0, 3).map(task => <Link key={task.id} to={taskHref(task)}>{shorten(task.title, 34)}</Link>)}
          {due.length > 3 && <span>{t('bulletin.andMore', { count: due.length - 3 }).trim()}</span>}
        </div>
      </footer>
    </div>
  )
}
