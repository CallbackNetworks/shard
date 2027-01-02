import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { hang } from '../../utils/hang'
import { buildShareSlice, SHARE_NODE_TYPES } from '../../utils/shareGraph'
import { readWaits } from '../../utils/waitChains'
import { listRows } from '../../utils/whereLayout'
import { litBy, readWork } from '../../utils/whereWork'
import { WaitsList } from '../structure/Waits'
import WhereList from '../structure/WhereList'
import { isBare, waitWords, whereWords } from '../structure/words'
import page from '../structure/Structure.module.css'
import s from './ShareStructure.module.css'

const TYPES = new Map(SHARE_NODE_TYPES.map(type => [type.key, type]))
const VIEWS = ['where', 'waits']

/**
 * The shared work read the way the owner's Hierarchy page reads theirs (ADR-0185): where
 * the unfinished work is, and what waits for what. `where` and `waits` say which of the
 * two there is anything to draw for.
 */
export function readStructure(payload, now = new Date()) {
  const slice = buildShareSlice(payload)
  const top = payload?.meta?.scope === 'identity' ? payload?.identity?.id || null : null
  const work = readWork(slice, TYPES, { now, focusId: top })
  const waits = readWaits(slice, TYPES, { now })
  // One project is the page's own heading already, and is not said again on every task.
  if ((payload?.projects || []).filter(p => p.status === 'active').length < 2) for (const task of waits.tasks.values()) task.project = null
  return { work, waits, top, name: payload?.identity?.name, views: VIEWS.filter(view => (view === 'where' ? !isBare(work) : waits.tasks.size > 0)) }
}

const Said = ({ title, line }) => <><h3 style={hang(title)}>{title}</h3>{line && <p>{line}</p>}</>

/**
 * The Structure section of a share page (ADR-0195): the owner's two pictures, as the
 * lists they become where there is no room for a drawing. A visitor has nowhere to go
 * from a row, so picking one lights what it touches and changes the sentence.
 */
export default function ShareStructure({ read }) {
  const { t } = useTranslation()
  const { work, waits, top, name, views } = read
  const root = useRef(null)
  const [asked, setAsked] = useState(null)
  const view = views.includes(asked) ? asked : views[0]
  const [pick, setPick] = useState({ view: null, at: null, copy: 0, open: null })
  // The page reads its data again every half minute, and what was picked may have gone.
  const here = pick.view === view && (view === 'where' ? work.has(pick.at) : waits.tasks.has(pick.at))
  const at = here ? pick.at : null, copy = here ? pick.copy : 0, open = pick.view === view ? pick.open : null

  const rows = useMemo(() => (view === 'where' ? listRows(work, { open, chosen: at }) : []), [view, work, open, at])
  const lit = useMemo(() => {
    if (!at) return null
    return view === 'where' ? litBy(work, at) : new Set([at, ...waits.after(at), ...waits.before(at)])
  }, [at, view, work, waits])
  // Letting go puts the keyboard back on the row that was held.
  const release = () => {
    setPick({ view, at: null, copy: 0, open })
    // Without scrolling: on a phone the row may be a screen below the link that let go.
    setTimeout(() => root.current?.querySelector(`button[data-id="${at}"]`)?.focus({ preventScroll: true }), 0)
  }
  // Escape lets go of a row first, wherever the keyboard is; with nothing held it is the
  // panel's, and closes it. A box opened over the page (Ask) has the key to itself.
  const letGo = useRef(release)
  letGo.current = release
  useEffect(() => {
    if (!at) return undefined
    const onKey = e => {
      if (e.key !== 'Escape') return
      const box = e.target.closest?.('[role="dialog"]')
      if ((box && !box.contains(root.current)) || document.querySelector('div[data-ask-box]')) return
      e.stopImmediatePropagation()
      letGo.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [at])
  const say = { t, types: TYPES, focusId: top, name }
  // Every sentence about a wait, to be set out of sight in the same place: the longest one
  // decides the room from the start, and no press moves a row.
  const unsaid = useMemo(() => {
    const all = view === 'waits' ? [...waits.tasks.keys()].map(id => waitWords(waits, id, true, { t })) : []
    return [...new Map(all.map(x => [`${x.title} ${x.line}`, x]))]
  }, [view, waits, t])
  // The words keep the most room they have needed in this view, so the rows under them
  // move down at most once and never back up under a finger. A new width starts over.
  const said = useRef(null)
  const [room, setRoom] = useState({ view: null, width: 0, height: 0 })
  // Measured after every render: what is said changes with what is held. It settles,
  // because the room only grows and an unchanged measure sets nothing.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- runs after every render on purpose
  useLayoutEffect(() => {
    const el = said.current
    if (!el) return
    // The width is the room's, not the sentence's: a shorter sentence is not a new width.
    const tall = node => node?.getBoundingClientRect().height || 0
    const width = el.parentElement.offsetWidth, height = Math.ceil(tall(el) + tall(el.nextElementSibling))
    setRoom(was => (was.view === view && was.width === width ? (height > was.height ? { ...was, height } : was) : { view, width, height }))
  })
  if (!view) return null

  const words = view === 'where' ? whereWords(work, at, say) : waitWords(waits, at || waits.first[0], !!at, say)
  // Whose a project is, the page has said at its top: a project picked out is named, and
  // the sentence under it says how it stands. With nothing picked, the line under the
  // sentence says what a line is, which a visitor has not been told.
  const spoken = view !== 'where' ? words
    : !at ? { ...words, line: t(work.rows.some(row => row.tasks.some(task => task.late != null)) ? 'share.reading.linesLate' : 'share.reading.lines') }
      : work.isStation(at) ? words : { ...words, title: work.place(at).name }
  const choose = (id, _el, nth = 0) => setPick(id === at && nth === copy ? { view, at: null, copy: 0, open } : { view, at: id, copy: nth, open })
  const unfold = row => setPick({ view, at: null, copy: 0, open: row.path.at(-1) || 'loose' })

  return (
    <div className={`${page.page} ${page.list} ${page.panel} ${s.root}`} ref={root}>
      {views.length > 1 && (
        <nav className={s.tabs} aria-label={t('hierarchy.questions')}>
          {views.map(key => <button key={key} type="button" aria-current={view === key ? 'true' : undefined} data-label={t(`hierarchy.ask.${key}`)} onClick={() => setAsked(key)}>{t(`hierarchy.ask.${key}`)}</button>)}
        </nav>
      )}
      <div className={s.words} data-view={view} style={{ minHeight: room.view === view ? room.height : undefined }}>
        <div className={s.said} ref={said}>
          <div role="status"><Said {...spoken} /></div>
          {unsaid.map(([key, x]) => <div key={key} className={s.unsaid} aria-hidden="true"><Said {...x} /></div>)}
        </div>
        {at ? <button type="button" onClick={release}>{t('hierarchy.showAll')}</button> : <span>{t('share.reading.pick')}</span>}
      </div>
      {view === 'where'
        ? <WhereList rows={rows} work={work} lit={lit} chosen={at} copy={copy} unit onPick={choose} onOpen={unfold} />
        : <WaitsList waits={waits} lit={lit} chosen={at} onPick={choose} />}
    </div>
  )
}
