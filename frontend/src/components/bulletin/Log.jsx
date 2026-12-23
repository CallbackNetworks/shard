import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { createActivityWatch, deleteActivityWatch, getActivity, getActivityWatches } from '../../api/client'
import { qk } from '../../api/queryKeys'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'
import { useRuleVocabulary } from '../../hooks/useRuleVocabulary'
import { activityHref } from '../../utils/nodeHref'
import { clockOf, toneOf } from '../../utils/bulletin'
import { absoluteTime } from '../../utils/datetime'
import RuleOutcomeChips from '../shared/RuleOutcomeChips'
import ActivityWatchPicker from '../ActivityWatchPicker'
import { storyHref } from './Headlines'
import { handName, tagOf } from './words'
import s from './Bulletin.module.css'

const PAGE = 100
const HANDS = ['agent', 'ci', 'automation', 'you', 'visitor']

// A watch names a node (its own rows and its whole subtree's) or a type (ADR-0105).
function watched(entry, watch) {
  if (watch.kind !== 'node') return entry.node_type === watch.target_type
  return entry.task_id === watch.target_id || entry.project_id === watch.target_id || entry.meta?.node_id === watch.target_id
}

function handLabel(hand, t) {
  switch (hand) {
    case 'agent': return t('bulletin.log.agents')
    case 'ci': return t('bulletin.hand.ci')
    case 'automation': return t('bulletin.hand.automation')
    case 'you': return t('bulletin.hand.you')
    default: return t('bulletin.log.visitors')
  }
}

const inked = text => text.split(/(\bfailed\b)/).map((part, i) => (part === 'failed' ? <b key={i} className={s.failedInk}>{part}</b> : part))

/** Everything ever written down, newest first, with the line where you left. */
export default function Log({ data, projects, sinceWords }) {
  const { t, i18n } = useTranslation()
  const lang = i18n.language
  const types = useNodeTypeMap()
  const qc = useQueryClient()
  const vocabulary = useRuleVocabulary()
  const [only, setOnly] = useState('all')
  const [project, setProject] = useState('')
  const { data: watches = [] } = useQuery({ queryKey: qk.activityWatches(), queryFn: getActivityWatches, staleTime: 60000 })
  const refresh = { onSuccess: () => qc.invalidateQueries({ queryKey: qk.activityWatches() }) }
  const add = useMutation({ mutationFn: createActivityWatch, ...refresh })
  const remove = useMutation({ mutationFn: deleteActivityWatch, ...refresh })
  const log = useInfiniteQuery({
    queryKey: qk.activity('log', project),
    queryFn: ({ pageParam }) => getActivity({ limit: PAGE, offset: pageParam, ...(project ? { project_id: project } : {}) }),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => (last.length === PAGE ? pages.length * PAGE : undefined),
  })

  const watch = watches.find(w => w.id === only)
  const rows = useMemo(() => (log.data?.pages.flat() || []).filter(e => (
    only === 'all' ? true : watch ? watched(e, watch) : e.hand === only
  )), [log.data, only, watch])
  const names = useMemo(() => Object.fromEntries(projects.map(p => [p.id, p.name])), [projects])
  const needs = data.stories.filter(x => x.group === 'needs_you' && (!project || x.project_id === project))
  const since = Date.parse(data.since)
  const title = only === 'needs' ? t('bulletin.log.needs', { count: needs.length })
    : watch ? watch.label
      : only === 'all' ? t('bulletin.log.title', { count: data.events.length }) : handLabel(only, t)

  const chip = (key, label) => (
    <button key={key} type="button" aria-pressed={only === key} onClick={() => setOnly(key)}>{label}</button>
  )
  return (
    <section className={s.log} aria-label={t('bulletin.seg.log')} data-tour="bulletin-log">
      <h1>{title}</h1>
      <div className={s.filters}>
        <div role="group" aria-label={t('bulletin.log.show')}>
          {chip('all', t('bulletin.log.all'))}
          {chip('needs', <>{t('bulletin.group.needsYou')} <span>{needs.length}</span></>)}
          {HANDS.map(h => chip(h, handLabel(h, t)))}
          {watches.map(w => (
            <span key={w.id} className={s.watch}>
              {chip(w.id, w.label)}
              <button type="button" aria-label={t('ticker.watchRemove', { label: w.label })} onClick={() => { if (only === w.id) setOnly('all'); remove.mutate(w.id) }}><X size={13} /></button>
            </span>
          ))}
          <ActivityWatchPicker
            onAddNode={n => add.mutate({ kind: 'node', target_id: n.id, label: n.title })}
            onAddType={(key, label) => add.mutate({ kind: 'node_type', target_type: key, label })}
            excludeNodeIds={watches.filter(w => w.kind === 'node').map(w => w.target_id)}
          />
        </div>
        <select value={project} onChange={e => setProject(e.target.value)} aria-label={t('bulletin.log.project')}>
          <option value="">{t('activity.allProjects')}</option>
          {projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
      </div>

      {only === 'needs' ? needs.map(x => (
        <Link key={x.id} className={s.line} to={storyHref(x, types)}>
          <time>{clockOf(x.at, lang)}</time><b className={s[`${toneOf(x.kind)}Ink`]}>{tagOf(x, t)}</b><span>{x.title}</span><small>{x.project_name}</small>
        </Link>
      )) : (
        <>
          {rows.map((e, i) => {
            const at = Date.parse(e.created_at)
            const crossed = data.left && only === 'all' && at <= since && (i === 0 || Date.parse(rows[i - 1].created_at) > since)
            const to = activityHref(e, types)
            const cells = (
              <>
                <time title={absoluteTime(e.created_at)}>{clockOf(e.created_at, lang)}</time>
                <b className={s[`${e.hand}Hand`]}>{handName(e.hand, e.hand_name, t)}</b>
                <span>{inked(e.detail || e.action)}<RuleOutcomeChips records={e.meta?.actions} specs={vocabulary?.action_values} /></span>
                <small>{names[e.project_id]}</small>
              </>
            )
            return (
              <Fragment key={e.id}>
                {crossed && <p className={s.left}>{sinceWords}</p>}
                {to ? <Link className={s.line} to={to}>{cells}</Link> : <div className={s.line}>{cells}</div>}
              </Fragment>
            )
          })}
          {!log.isLoading && !rows.length && <p className={s.left}>{t('activity.noActivity')}</p>}
          {log.hasNextPage && (
            <button type="button" className={s.earlier} disabled={log.isFetchingNextPage} onClick={() => log.fetchNextPage()}>
              {log.isFetchingNextPage ? t('loading') : t('bulletin.log.earlier')}
            </button>
          )}
        </>
      )}
    </section>
  )
}
