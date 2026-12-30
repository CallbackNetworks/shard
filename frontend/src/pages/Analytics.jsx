import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigationType, useSearchParams } from 'react-router'
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { getWorkHistory } from '../api/client'
import { qk } from '../api/queryKeys'
import { useIdentityFocus } from '../context/IdentityFocusContext'
import useClock from '../hooks/useClock'
import { nodeHref, taskHref } from '../utils/nodeHref'
import { refreshInterval, useUiPrefs } from '../utils/uiPrefs'
import { ROWS, ROWS_LOW, ageStops, csvOf, hasPile, tableOf } from '../utils/workHistory'
import Foot from '../components/bulletin/Foot'
import Third from '../components/bulletin/Third'
import { Plan, Projects } from '../components/analytics/Beside'
import Guess from '../components/analytics/Guess'
import Pile from '../components/analytics/Pile'
import Time from '../components/analytics/Time'
import { ageSaid, clausesOf, guessWords, kept, pileWords, plainly, soFar, span, timeWords, weekSaid } from '../components/analytics/words'
import b from '../components/bulletin/Bulletin.module.css'
import s from '../components/analytics/Analytics.module.css'

const VIEWS = ['pile', 'time', 'guess']
// A row of the estimates needs this much height, and no more than that.
const ROW = 26, TALL = 56, HEAD = 40
const MOST = 14, MOST_NARROW = 8

/** The size of the box a picture stands in, whatever the words under it leave. */
function useSize(ref, on) {
  const [size, setSize] = useState([900, 320])
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return undefined
    const read = () => { if (el.clientWidth && el.clientHeight) setSize(was => (was[0] === el.clientWidth && was[1] === el.clientHeight ? was : [el.clientWidth, el.clientHeight])) }
    read()
    if (typeof ResizeObserver === 'undefined') return undefined
    const watch = new ResizeObserver(read)
    watch.observe(el)
    return () => watch.disconnect()
  }, [ref, on])
  return size
}

const roomNow = () => (window.innerWidth <= 900 ? 'narrow' : window.innerHeight < 800 ? 'low' : 'full')
function useRoom() {
  const [room, setRoom] = useState(roomNow)
  useEffect(() => {
    const read = () => setRoom(roomNow())
    window.addEventListener('resize', read)
    return () => window.removeEventListener('resize', read)
  }, [])
  return room
}

/** A headline whose clauses stay whole: a line ends at a Chinese comma, not inside a word. */
const clauses = title => (title.includes('\uff0c') ? <span>{title.split(/(?<=\uff0c)/).map(part => <span key={part} className={s.clause}>{part}</span>)}</span> : title)

/** The line under it: a short clause is not broken, a long one is broken like any text. */
const inClauses = said => {
  const parts = clausesOf(said)
  return parts.some(p => p.whole) ? parts.map((p, i) => <span key={i} className={p.whole ? s.whole : undefined}>{p.text}</span>) : kept(said)
}

/**
 * Analytics (ADR-0184): is work piling up, how long does it take, are the estimates right.
 *
 * One question an angle, one picture, one answer from the server. The angle and the
 * project are in the address, so all three follow the project and Back undoes a choice.
 * The words are set first and the picture takes the room they leave.
 */
export default function Analytics({ onNewTask }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const prefs = useUiPrefs(), clock = useClock(), room = useRoom(), narrow = room === 'narrow'
  const { focusTarget } = useIdentityFocus()
  const [params, setParams] = useSearchParams()
  const view = VIEWS.includes(params.get('view')) ? params.get('view') : 'pile'
  const chosen = params.get('project') || null
  const address = useCallback(next => {
    const to = { view, project: chosen, ...next }
    return Object.fromEntries(Object.entries({ view: to.view === 'pile' ? null : to.view, project: to.project }).filter(([, v]) => v))
  }, [view, chosen])
  const search = next => `?${new URLSearchParams(address(next))}`

  const within = focusTarget?.project_ids
  const { data, error, isError, isPlaceholderData, refetch } = useQuery({
    queryKey: qk.workHistory(chosen || 'all', focusTarget?.id),
    queryFn: () => getWorkHistory({ project: chosen, within }),
    placeholderData: keepPreviousData, refetchInterval: refreshInterval(120000, prefs), staleTime: 30000,
    retry: (tries, e) => e?.response?.status !== 404 && tries < 1,
  })
  // A link to a project that is gone shows everything instead of nothing.
  const gone = chosen && error?.response?.status === 404
  useEffect(() => { if (gone) setParams(address({ project: null }), { replace: true }) }, [gone, address, setParams])

  // Which step of the curve is being read; a new question or project lets go of it.
  const place = `${view} ${chosen}`
  const [reading, setReading] = useState({ place, at: null })
  const at = reading.place === place ? reading.at : null
  const onAt = useCallback(next => setReading({ place, at: next }), [place])

  // The rail is lettering over this page, as it is over a picture.
  useEffect(() => {
    document.documentElement.setAttribute('data-scene', 'on')
    return () => document.documentElement.removeAttribute('data-scene')
  }, [])
  // Back, and a control that went away with the choice it belonged to, put the keyboard at
  // the headline; anything still on the page keeps it. The way out of a project goes only
  // when the answer without it is here, so that is looked at again then.
  const root = useRef(null), was = useRef(place), chose = useRef(false), how = useNavigationType()
  const told = data?.project?.id
  useEffect(() => {
    const moved = was.current !== place
    was.current = place
    if (moved) chose.current = true
    if (chose.current && ((moved && how === 'POP') || document.activeElement === document.body)) root.current?.querySelector('h1')?.focus({ preventScroll: true })
  }, [place, how, told])

  const board = useRef(null)
  const pile = data?.pile, time = data?.time, guess = data?.guess
  const drawn = !!data && { pile: () => hasPile(pile), time: () => !!time.curve, guess: () => guess.rows.length > 0 }[view]()
  const [width, height] = useSize(board, `${view} ${drawn}`)
  const most = narrow ? MOST_NARROW : Math.max(3, Math.min(MOST, Math.floor((height - HEAD) / ROW)))
  const guesses = guess?.rows.slice(0, most) || []

  const everything = focusTarget ? focusTarget.name : t('analytics.everything')
  const name = data?.project?.name
  const say = data && {
    pile: () => pileWords(pile, { t, lang }),
    time: () => timeWords(time, { t }),
    guess: () => guessWords(guess, { t, name }),
  }[view]()
  const words = say && { ...say, title: kept(say.title) }
  // Reading the curve changes the line under the headline, never the headline, and the line
  // keeps room for the longest of them: a picture that moves under the pointer cannot be read.
  const readings = useMemo(() => {
    if (view === 'pile') return pile?.weeks.map(week => weekSaid(week, t, lang)) || []
    return view === 'time' && time?.curve ? ageStops(time.curve).map(point => ageSaid(point, t)) : []
  }, [view, pile, time, t, lang])
  const line = !drawn || !readings.length ? words && inClauses(words.line) : (
    <span className={s.hold} data-rest={plainly(words.line)} data-read={plainly(readings.reduce((a, c) => (c.length > a.length ? c : a), ''))}><span>{inClauses(at == null ? words.line : readings[at])}</span></span>
  )
  const live = data?.projects.some(p => p.id === data.project?.id)
  const tasks = only => (!data.project ? `/?tab=tasks&only=${only}` : live ? `/?tab=tasks&only=${only}&project=${data.project.id}` : nodeHref({ id: data.project.id, type: 'project' }))
  const action = () => {
    if (view !== 'guess' && !data.pile.tasks) return onNewTask ? { onPress: onNewTask, label: t('analytics.empty.new') } : null
    if (view === 'pile') return pile.open > 0 ? { to: tasks('open'), label: t('analytics.pile.see') } : null
    if (view === 'time' && time.past_month > 0) return { to: tasks('month_old'), label: t('analytics.time.see', { count: time.past_month }) }
    return null
  }
  const everythingHere = view === 'guess' && guess?.fallback
  const where = data?.project && !everythingHere
    ? { to: search({ project: null }), name: <span className={s.only}><b>{name}</b><span><i>{t('scene.comma')}</i>{t('analytics.showAll')}</span></span> }
    : { name: everything }

  const note = () => {
    if (view === 'guess') return t('analytics.note.guess')
    // What is missing from a count matters more than how it was made: the guide says the rest.
    if (data.left_out > 0) return t('analytics.note.leftOut', { count: data.left_out })
    return view === 'pile' ? t('analytics.note.pile') : t('analytics.note.time', { count: time.tasks })
  }
  const download = () => {
    const file = new Blob([csvOf(tableOf(view, data, key => t(`analytics.csv.${key}`)))], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(file)
    a.download = [`shard-${view}`, !everythingHere && name?.replace(/[\\/:*?"<>|\s]+/g, '-'), data.now.slice(0, 10)].filter(Boolean).join('-') + '.csv'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  }
  const beside = () => {
    if (view === 'guess') return <Plan plan={guess.plan} />
    // Nothing is judged yet: a table of noughts beside that would say less than nothing.
    return data.projects.length > 0 && <Projects projects={data.projects} view={view} chosen={chosen} most={room === 'low' ? ROWS_LOW : ROWS} onChoose={project => setParams(address({ project }))} />
  }
  const side = data && beside()
  const corner = () => {
    if (view === 'pile') return !pile.first && drawn ? t('analytics.weeks') : null
    if (view !== 'guess' || !guess.tasks) return null
    return guess.tasks > guesses.length ? t('analytics.guess.furthest', { shown: guesses.length, count: guess.tasks }) : t('analytics.guess.tasks', { count: guess.tasks })
  }

  return (
    <div className={`${b.scene} ${s.page}`} ref={root} data-segment={view}>
      <div className={`${b.shade} ${b.studio}`} />
      <nav className={b.tabs} aria-label={t('analytics.questions')} data-tour="analytics-questions">
        {VIEWS.map(key => (
          <button key={key} type="button" aria-current={view === key ? 'page' : undefined} onClick={() => view !== key && setParams(address({ view: key }))}>{t(narrow ? `analytics.short.${key}` : `analytics.ask.${key}`)}</button>
        ))}
        {data && corner() && <span>{corner()}</span>}
      </nav>

      {!data && !isError && <p className={b.sr} role="status">{t('loading')}</p>}
      {isError && !data && !gone && (
        <div className={s.stand}>
          <div className={s.desk}><Third id="error" short tag={t('analytics.noAnswer')} title={t('analytics.error')} line={<button type="button" onClick={() => refetch()}>{t('analytics.retry')}</button>} /></div>
        </div>
      )}
      {data && (
        <div className={`${s.stand} ${drawn ? '' : s.bare}`} aria-busy={isPlaceholderData || undefined}>
          {drawn && (
            <div
              ref={board} className={`${s.board} ${view === 'guess' ? s.list : ''}`} data-tour="analytics-chart"
              style={view === 'guess' ? { '--tall': `${HEAD + Math.min(MOST, guess.rows.length) * TALL}px` } : undefined}
            >
              {view === 'pile' && <Pile pile={pile} width={width} height={height} narrow={narrow} at={at} onAt={onAt} />}
              {view === 'time' && <Time time={time} width={width} height={height} narrow={narrow} at={at} onAt={onAt} />}
              {view === 'guess' && <Guess rows={guesses} />}
            </div>
          )}
          {view === 'time' && time.each?.length > 0 && (
            <ol className={s.told}>
              {time.each.map(task => (
                <li key={task.id}><Link to={taskHref(task)}>{task.title || t('analytics.untitled')}</Link><span>{t(`analytics.time.each.${task.status}`, { span: (task.status === 'open' ? soFar : span)(task.age, t) })}</span></li>
              ))}
            </ol>
          )}
          <div className={`${s.desk} ${side ? '' : s.alone}`}>
            <Third id="answer" short live tag={words.tag} where={where} title={clauses(words.title)} line={line} action={action()} data-tour="analytics-answer" />
            {side}
          </div>
        </div>
      )}

      <Foot now={clock}>
        {drawn && (
          <>
            <button type="button" className={s.file} onClick={download} data-tour="analytics-csv">{t('analytics.download')}</button>
            <span className={view !== 'guess' && data.left_out > 0 ? undefined : s.note}>{inClauses(note())}</span>
          </>
        )}
      </Foot>
    </div>
  )
}
