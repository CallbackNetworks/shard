import { useMemo, useState } from 'react'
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
  const [asked, setAsked] = useState(null)
  const view = views.includes(asked) ? asked : views[0]
  const [pick, setPick] = useState({ view: null, at: null, copy: 0, open: null })
  const { at, copy, open } = pick.view === view ? pick : { at: null, copy: 0, open: null }

  const rows = useMemo(() => (view === 'where' ? listRows(work, { open, chosen: at }) : []), [view, work, open, at])
  const lit = useMemo(() => {
    if (!at) return null
    return view === 'where' ? litBy(work, at) : new Set([at, ...waits.after(at), ...waits.before(at)])
  }, [at, view, work, waits])
  if (!view) return null

  const say = { t, types: TYPES, focusId: top, name }
  const said = view === 'where' ? whereWords(work, at, say) : waitWords(waits, at || waits.first[0], !!at, say)
  // Whose a project is, the page has said at its top: a project picked out is named, and
  // the sentence under it says how it stands.
  const spoken = view === 'where' && at && !work.isStation(at) ? { ...said, title: work.place(at).name } : said
  const choose = (id, _el, nth = 0) => setPick(id === at && nth === copy ? { view, at: null, copy: 0, open } : { view, at: id, copy: nth, open })
  const unfold = row => setPick({ view, at: null, copy: 0, open: row.path.at(-1) || 'loose' })

  return (
    <div className={`${page.page} ${page.list} ${page.beside} ${s.root}`}>
      {views.length > 1 && (
        <nav className={s.tabs} aria-label={t('hierarchy.questions')}>
          {views.map(key => <button key={key} type="button" aria-current={view === key ? 'page' : undefined} onClick={() => setAsked(key)}>{t(`hierarchy.ask.${key}`)}</button>)}
        </nav>
      )}
      <div className={s.words}>
        <h3 aria-live="polite">{spoken.title}</h3>
        {spoken.line && <p>{spoken.line}</p>}
        {at && <button type="button" onClick={() => setPick({ view, at: null, copy: 0, open })}>{t('hierarchy.showAll')}</button>}
      </div>
      {view === 'where'
        ? <WhereList rows={rows} work={work} lit={lit} chosen={at} copy={copy} onPick={choose} onOpen={unfold} />
        : <WaitsList waits={waits} lit={lit} chosen={at} onPick={choose} />}
    </div>
  )
}
