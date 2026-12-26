import { useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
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
  if (!view) return null

  const say = { t, types: TYPES, focusId: top, name }
  const said = view === 'where' ? whereWords(work, at, say) : waitWords(waits, at || waits.first[0], !!at, say)
  // Whose a project is, the page has said at its top: a project picked out is named, and
  // the sentence under it says how it stands. With nothing picked, the line under the
  // sentence says what a line is, which a visitor has not been told.
  const spoken = view !== 'where' ? said
    : !at ? { ...said, line: t('share.reading.lines') }
      : work.isStation(at) ? said : { ...said, title: work.place(at).name }
  const choose = (id, _el, nth = 0) => setPick(id === at && nth === copy ? { view, at: null, copy: 0, open } : { view, at: id, copy: nth, open })
  const unfold = row => setPick({ view, at: null, copy: 0, open: row.path.at(-1) || 'loose' })
  // Letting go puts the keyboard back on the row that was held.
  const release = () => {
    const held = at
    setPick({ view, at: null, copy: 0, open })
    setTimeout(() => root.current?.querySelector(`button[data-id="${held}"]`)?.focus(), 0)
  }
  // Escape lets go of a row first; with nothing held it is the panel's, and closes it.
  const onKey = e => { if (e.key === 'Escape' && at) { e.stopPropagation(); release() } }

  return (
    <div className={`${page.page} ${page.list} ${s.root}`} ref={root} onKeyDown={onKey}>
      {views.length > 1 && (
        <nav className={s.tabs} aria-label={t('hierarchy.questions')}>
          {views.map(key => <button key={key} type="button" aria-current={view === key ? 'true' : undefined} data-label={t(`hierarchy.ask.${key}`)} onClick={() => setAsked(key)}>{t(`hierarchy.ask.${key}`)}</button>)}
        </nav>
      )}
      <div className={s.words}>
        <div role="status">
          <h3>{spoken.title}</h3>
          {spoken.line && <p>{spoken.line}</p>}
        </div>
        {at && <button type="button" onClick={release}>{t('hierarchy.showAll')}</button>}
      </div>
      {view === 'where'
        ? <WhereList rows={rows} work={work} lit={lit} chosen={at} copy={copy} unit onPick={choose} onOpen={unfold} />
        : <WaitsList waits={waits} lit={lit} chosen={at} onPick={choose} />}
    </div>
  )
}
