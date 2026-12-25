import { BAD, DAY, HOLES } from '../../utils/deliveryStanding'

// Every sentence the delivery page says (ADR-0186). Fixed sentences with the counted
// numbers put in, from the same reading the lines are drawn from.

const midnight = ms => new Date(ms).setHours(0, 0, 0, 0)
const daysBack = (now, ms) => Math.round((midnight(now) - midnight(ms)) / DAY)
const partOf = h => (h < 5 ? 'night' : h < 11 ? 'morning' : h < 13 ? 'noon' : h < 18 ? 'afternoon' : 'evening')

export const dateOf = (ms, lang) => new Date(ms).toLocaleDateString(lang, { month: 'short', day: 'numeric' })
export const clockOf = ms => { const d = new Date(ms); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` }

/** How far back a person would say it: a part of the day for this week, a date for the rest. */
export function when(ms, { t, lang, now }) {
  const n = daysBack(now, ms), part = t(`deliveries.part.${partOf(new Date(ms).getHours())}`)
  if (n === 0) return t('deliveries.when.today', { part })
  if (n === 1) return t('deliveries.when.yesterday', { part })
  if (n < 7) return t('deliveries.when.weekday', { part, day: new Date(ms).toLocaleDateString(lang, { weekday: lang.startsWith('zh') ? 'short' : 'long' }) })
  return dateOf(ms, lang)
}
const on = (ms, c) => t2(c, daysBack(c.now, ms) < 2 ? 'deliveries.on.near' : 'deliveries.on.day', { when: when(ms, c) })
const t2 = (c, key, opts) => c.t(key, opts)

export const eventName = (ev, t) => t(`deliveries.ev.${ev}`, { defaultValue: ev })
/** A short name stays on one line in a headline. */
const oneLine = name => (name.length < 19 ? name.replace(/ /g, '\u00a0') : name)

const INTEGRATIONS = '/integrations'

/**
 * The words over the picture: what kind of thing is being said, one sentence, a line of
 * why, and what can be done.
 *
 * @param board  every place with how it stands
 * @param c      t, lang, now, at (the place picked out), sure (the place a re-send is
 *               being confirmed for), did (what a re-send just came to), top (say the
 *               overall answer even though a place is picked)
 */
export function plateWords(board, c) {
  const { t } = c
  const bad = board.filter(b => BAD.includes(b.r.s)), holes = board.filter(b => HOLES.includes(b.r.s))
  const live = board.filter(b => b.p.sent.length), pick = c.top ? null : board.find(b => b.p.id === c.at)
  const link = label => ({ to: INTEGRATIONS, label })
  const act = (name, label, id) => ({ act: name, id, label })
  const logs = (p, only) => ({ act: 'log', id: p?.id || '', only: !!only, label: only ? t(p?.sent.filter(x => x.state !== 'ok').length === 1 ? 'deliveries.which1' : 'deliveries.which') : t('deliveries.see') })
  const tag = key => t(`deliveries.tag.${key}`)

  if (!board.length) return { tag: tag('none'), title: t('deliveries.empty'), lines: [t('deliveries.emptyMore')], actions: [link(t('deliveries.add'))], bare: true }
  if (!live.length && !pick) {
    // Only tests were sent: nothing to say about arriving, and the log that holds them stays in reach.
    const tested = board.some(b => b.p.tests)
    return { tag: tag('quiet'), title: t('deliveries.none'), lines: [t('deliveries.noneMore')], actions: [link(t('deliveries.openAll')), ...(tested ? [logs(null)] : [])], bare: true }
  }
  const one = pick || (bad.length === 1 ? bad[0] : live.length === 1 ? live[0] : null)
  if (!one) {
    const look = b => act('pick', b.p.name.length > 24 ? t('deliveries.lookIt') : t('deliveries.look', { name: b.p.name }), b.p.id)
    if (bad.length) {
      return {
        tag: tag('broken'),
        title: t(bad.some(b => b.r.s !== 'broken') ? 'deliveries.mixed' : 'deliveries.many', { count: bad.length }),
        lines: bad[0].r.s === 'broken' ? [t('deliveries.longest', { name: bad[0].p.name, when: when(bad[0].r.since, c) })] : [],
        actions: [look(bad[0])],
      }
    }
    if (holes.length) {
      const unsure = holes.every(b => b.r.s === 'unsure')
      return {
        tag: tag(unsure ? 'unsure' : 'holes'),
        title: holes.length === 1 ? t(holes[0].r.s === 'unsure' ? 'deliveries.maybeNow' : 'deliveries.goodNow', { name: oneLine(holes[0].p.name) }) : t('deliveries.goodNow2'),
        lines: [],
        actions: holes.length === 1 ? [look(holes[0])] : [{ act: 'log', id: '', only: true, label: t('deliveries.which') }],
      }
    }
    return { tag: tag('good'), title: t('deliveries.good'), lines: [], actions: [logs()] }
  }

  const { r } = one, p = one.p, name = oneLine(p.name), did = c.did?.id === p.id ? c.did : null
  const out = { id: p.id, picked: !!pick }
  const past = ['holes', 'back'].includes(r.s)
  const reason = (why, was) => t(`deliveries.${was ? 'was' : 'why'}.${why}`)
  const because = () => (p.said && r.s !== 'holes' && r.why !== 'down'
    ? t('deliveries.said', { why: reason(r.why, past), said: p.said })
    : t('deliveries.stop', { why: reason(r.why, past) }))
  const names = (r.ev || []).map(ev => eventName(ev, t)).join(t('deliveries.or'))
  const many = r.m?.length || 0
  const title = {
    back: () => t('deliveries.worked', { name }),
    broken: () => t('deliveries.broken', { name, when: when(r.since, c) }),
    part: () => t('deliveries.part', { name, events: names }),
    backEv: () => t('deliveries.workedEv', { name, events: names }),
    last1: () => (r.ev ? t('deliveries.lastEv', { name, events: names }) : t('deliveries.last1', { name })),
    unsure: () => t('deliveries.maybe', { name }),
    holes: () => (r.once ? t('deliveries.hole', { name, when: on(r.since, c) }) : t('deliveries.holeMany', { name })),
    fine: () => t('deliveries.fine', { name }),
    quiet: () => t('deliveries.quietH', { name }),
    off: () => t('deliveries.offH', { name }),
  }[r.s]()

  // Asked whether to send: the same headline, what will happen, and the two answers.
  if (c.sure === p.id && many) {
    return {
      ...out, title,
      tag: tag(r.s === 'backEv' ? 'back' : r.s === 'last1' ? 'lastGave' : r.s),
      lines: r.s === 'unsure' ? [t('deliveries.ask'), t('deliveries.wasCut')] : p.first ? [t('deliveries.ask'), t('deliveries.askTwo')] : [t('deliveries.ask')],
      actions: [act('rest', t('deliveries.yes'), p.id), act('nosend', t('deliveries.no'), p.id)],
    }
  }
  if (did?.s === 'halt' && many) {
    return {
      ...out, tag: tag('halt'),
      title: t(did.n ? 'deliveries.halt' : 'deliveries.halt0', { name }),
      lines: [did.n ? t('deliveries.haltMore', { count: did.n, left: many }) : t('deliveries.halt0More'), ...(did.why ? [t('deliveries.stop', { why: reason(did.why) })] : [])],
      actions: [act('ask', t(did.n ? 'deliveries.goOn' : 'deliveries.fill'), p.id), logs(p, true)],
    }
  }
  if (r.s === 'back' || r.s === 'backEv') return { ...out, tag: tag('back'), title, lines: [t('deliveries.rest')], actions: [act('ask', t('deliveries.sendRest'), p.id), logs(p, true)] }
  if (r.s === 'last1' && r.ev && !r.again && r.why !== 'body') {
    return { ...out, tag: tag('lastGave'), title, lines: [t('deliveries.stop', { why: reason(r.why, true) })], actions: [act('ask', t('deliveries.fill'), p.id), logs(p, true)] }
  }
  if (r.s === 'last1') return { ...out, tag: tag(r.again ? 'last1' : 'lastGave'), title, lines: r.again ? [because(), t('deliveries.soon')] : [because()], actions: [link(t(`deliveries.do.${r.why}`)), logs(p, true)] }
  if (did?.s === 'all' && !many) {
    return p.first
      ? { ...out, tag: tag('back'), title: t('deliveries.worked', { name }), lines: [t('deliveries.sentTwo')], actions: [logs(p)] }
      : { ...out, tag: tag('whole'), title: t('deliveries.whole', { name }), lines: [t(did.cut ? 'deliveries.sentCut' : 'deliveries.sentAll')], actions: [logs(p)] }
  }
  if (r.s === 'broken') {
    return {
      ...out, tag: tag('broken'), title,
      lines: did?.s === 'no' ? [t('deliveries.still'), because()] : [because()],
      actions: did?.s === 'busy' ? [{ label: t('deliveries.trying'), disabled: true }] : [link(t(`deliveries.do.${r.why}`)), act('try', t('deliveries.try1'), p.id), logs(p, true)],
    }
  }
  if (r.s === 'part') return { ...out, tag: tag('part'), title, lines: [because()], actions: [link(t(`deliveries.do.${r.why}`)), logs(p, true)] }
  if (r.s === 'unsure') return { ...out, tag: tag('unsure'), title, lines: [because()], actions: [act('ask', t('deliveries.fillCut'), p.id), logs(p, true)] }
  if (r.s === 'holes') return { ...out, tag: tag('holes'), title, lines: [because()], actions: [act('ask', t('deliveries.fill'), p.id), logs(p, true)] }
  if (r.s === 'fine') return { ...out, tag: tag('fine'), title, lines: [t('deliveries.total', { count: p.sent.length })], actions: [logs(p), link(t('deliveries.open'))] }
  if (r.s === 'quiet') return { ...out, tag: tag('quiet'), title, lines: p.events.length ? [t('deliveries.waits', { events: p.events.map(ev => eventName(ev, t)).join(t('deliveries.and')) })] : [], actions: [link(t('deliveries.open'))] }
  return { ...out, tag: tag(r.s), title, lines: [t(`deliveries.${r.s}More`)], actions: [link(t('deliveries.open'))] }
}

/**
 * One place in a line, for a card that already carries its name (the integrations page):
 * how it stands, why, and whether that is trouble. A place switched off says nothing;
 * what it sent before can still be looked up.
 */
export function standingOf(b, c) {
  const { r, p } = b, { t } = c
  if (r.s === 'off') return { head: '', more: '', bad: false, missed: 0, any: p.sent.length + (p.tests || 0) > 0 }
  const events = (r.ev || []).map(ev => eventName(ev, t)).join(t('deliveries.or'))
  const missed = r.m?.length || 0
  const key = r.s === 'holes' ? (r.once ? 'hole' : 'holeMany') : r.s === 'last1' && r.ev ? 'lastEv' : r.s
  const head = t(`deliveries.is.${key}`, { events, count: missed, when: r.s === 'holes' ? on(r.since, c) : r.since ? when(r.since, c) : '' })
  const past = ['holes', 'back', 'backEv'].includes(r.s)
  // A fragment beside a link, so it ends without the full stop a sentence on a plate has.
  const more = (r.s === 'fine' ? t('deliveries.total', { count: p.sent.length })
    : r.why ? t(`deliveries.${past ? 'was' : 'why'}.${r.why}`) : '').replace(/[。.]$/, '')
  return { head, more, bad: BAD.includes(r.s), missed, any: p.sent.length + (p.tests || 0) > 0 }
}

/** What stands under a place's name: only what is wrong with it. */
export function underOf(b, { t }) {
  const { r, p } = b
  if (r.s === 'unsure') return { text: t('deliveries.unsure', { count: r.m.length }) }
  if (r.m?.length) return { text: t(p.first && r.s !== 'back' ? 'deliveries.missed2' : 'deliveries.missed', { count: r.m.length }), bad: true }
  if (r.s === 'fine') return null
  return { text: t(`deliveries.idle.${r.s}`) }
}

/** How one delivery came out, for its row in the list. */
export const outcomeOf = (row, t) => (row.state === 'ok' ? t('deliveries.arrived')
  : row.state === 'sending' ? t('deliveries.sending')
    : row.state === 'again' ? t('deliveries.shortAgain', { why: t(`deliveries.short.${row.why}`) }) : t(`deliveries.short.${row.why}`))
