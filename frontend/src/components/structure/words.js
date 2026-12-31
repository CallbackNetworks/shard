import { INBOX, lateOf, oldestOf } from '../../utils/whereWork'
import { nodeHref, taskHref } from '../../utils/nodeHref'
import { isKnownKind, kindName } from '../../utils/kindName'

// Every sentence the Hierarchy page says (ADR-0185). Fixed sentences with the counted
// numbers put in, from the same lists the lines are drawn from.

const wide = x => (x.charCodeAt(0) > 0x2e7f ? 2 : 1), widthOf = name => [...name].reduce((n, x) => n + wide(x), 0)
/** A name inside a sentence. The whole of it is on its own row. */
export function brief(name, room = 44) {
  for (let i = 0; i < name.length; i++) {
    room -= wide(name[i])
    if (room >= 0) continue
    // Between two words when there is a gap not far back.
    const gap = /\s/.test(name[i]) ? i : name.lastIndexOf(' ', i)
    return `${name.slice(0, gap > i * 0.6 ? gap : i).trimEnd()}\u2026`
  }
  return name
}
/** What the names in a headline may take between them, by how many there are. */
const ROOM = [0, 56, 66, 72]
/** Names for one headline: whole when they fit it together, and the longest gives way first. */
export function fit(...names) {
  const wides = names.map(widthOf), room = ROOM[names.length]
  let most = room
  while (wides.reduce((n, x) => n + Math.min(x, most), 0) > room) most -= 1
  return names.map(name => brief(name, most))
}
const together = (t, ...parts) => parts.filter(Boolean).join(t('hierarchy.gap'))
const openLabel = (type, t) => t(`hierarchy.open.${isKnownKind(type) ? type : 'other'}`)
export const rowName = (row, t) => (row.fold ? t(row.idle ? 'hierarchy.idle' : 'hierarchy.others', { count: row.fold.length }) : row.row.id === INBOX || row.row.direct ? t('hierarchy.outside') : row.row.name)

/** The numbers behind a row's name. The measuring and the drawing both read these. */
export function tailOf(row, t) {
  if (row.fold && row.idle) return []
  const count = row.tasks.length, late = lateOf(row.tasks)
  const failed = row.fold ? row.fold.reduce((n, r) => n + r.row.failed, 0) : row.row.failed
  const closed = row.fold ? row.fold.reduce((n, r) => n + r.row.failedClosed, 0) : row.row.failedClosed
  if (!count && !failed) return [{ kind: 'quiet', text: t(row.row?.total ? 'hierarchy.done' : 'hierarchy.nothing') }]
  return [
    count > 0 && { kind: 'count', text: String(count) },
    late > 0 && { kind: 'late', text: t('hierarchy.late', { count: late }) },
    // "Also" is for failed ones that are not among the unfinished before them.
    failed > 0 && { kind: 'failed', text: t(count && closed === failed ? 'hierarchy.alsoFailed' : 'hierarchy.failed', { count: failed }) },
  ].filter(Boolean)
}

/** Where else a row is, for a list and for a screen reader, which cannot follow a line. */
export function asideOf(row, work, t, told) {
  const here = row.path.at(-1), under = here && here !== row.row?.id && work.place(here).name
  if (row.fold) return !told && under ? t('hierarchy.under', { name: brief(under) }) : ''
  const place = row.row, said = []
  // In a list whoever it is under stands over it.
  if (!told && !row.sub && under) said.push(t(place.routes[0].owned ? 'hierarchy.ownedBy' : 'hierarchy.under', { name: brief(under) }))
  if (row.sub) said.push(t('hierarchy.inside', { name: brief(work.place(place.inside).name) }))
  if ((told || row.sub) && (row.owned ?? place.routes[0].owned)) said.push(t('hierarchy.notFiled'))
  const others = new Set(place.routes.map(way => way.path.at(-1)).filter(id => id && id !== here))
  if (!row.sub) for (const id of others) said.push(t('hierarchy.alsoIn', { name: brief(work.place(id).name) }))
  return said.join(t('hierarchy.comma'))
}

const seeAll = t => ({ to: '/?tab=tasks&only=open', label: t('hierarchy.see') })

/** Nothing to draw: which of the reasons it is, and what to do about it. */
function bareWords(work, { t, name }) {
  if (work.projects.length === 1 && !work.homes && work.total) {
    return { tag: t('hierarchy.tag.one'), title: t('hierarchy.all.only', { name: fit(work.projects[0].name)[0] }), line: t('hierarchy.left', { count: work.total }), actions: [seeAll(t)] }
  }
  // Failed is not finished, though nothing is left to do in it.
  const failed = work.rows.reduce((n, row) => n + row.failedClosed, 0), sorry = failed > 0 && { tag: t('hierarchy.tag.failed'), actions: [{ to: '/?tab=tasks&only=failed', label: t('hierarchy.seeFailed') }] }
  if (name) return { tag: t('hierarchy.tag.done'), title: t('hierarchy.stop.idle', { name: fit(name)[0] }), line: together(t, failed > 0 && t('hierarchy.body.failed', { count: failed }), t('hierarchy.doneLine')), ...sorry }
  if (failed) return { title: t('hierarchy.failedAll', { count: failed }), line: t('hierarchy.doneLine'), ...sorry }
  if (work.projects.length) return { tag: t('hierarchy.tag.done'), title: t('hierarchy.doneAll'), line: t('hierarchy.doneLine') }
  return { tag: t('hierarchy.tag.empty'), title: t('hierarchy.empty'), line: t('hierarchy.emptyLine'), actions: [{ to: '/?new=project', label: t('hierarchy.newProject') }] }
}

const NEARLY = 0.9
function allWords(work, { t }) {
  const tops = work.tops(), n = work.total, [first, second] = tops, part = first.count / n, busy = tops.filter(x => x.count).length
  const name = first.id === INBOX ? t('hierarchy.outsideName') : fit(work.place(first.id).name)[0], ahead = first.count >= (second?.count || 0) * 1.5
  const flat = !work.homes
  // Work is in a place and with a person.
  const who = work.place(first.id)?.type === 'identity' ? 'With' : ''
  const said = () => {
    if (part === 1) return { tag: 'one', title: t(`hierarchy.all.only${who}`, { name }) }
    if (part >= NEARLY) return { tag: 'one', title: t(`hierarchy.all.nearly${who}`, { name }) }
    if (part > 0.55) return { tag: 'one', title: t(`hierarchy.all.over${who}`, { name }) }
    if (part >= 0.42 && first.count > second.count) return { tag: 'part', title: t(`hierarchy.all.half${who}`, { name }) }
    if (flat) return { tag: 'spread', title: t('hierarchy.all.flat', { count: work.projects.length }) }
    return ahead ? { tag: 'part', title: t(`hierarchy.all.most${who}`, { name }) } : { tag: 'spread', title: t('hierarchy.all.spread', { count: busy }) }
  }
  const { tag, title } = said()
  // What a colour means is said only when it is on screen.
  const any = key => work.rows.some(row => row.tasks.some(task => task[key]))
  return {
    tag: t(`hierarchy.tag.${tag}`), title,
    line: together(t,
      t(any('late') ? 'hierarchy.linesLate' : 'hierarchy.lines', { count: n }), any('failed') && t('hierarchy.failing'),
      work.twice > 0 && t('hierarchy.twice', { count: work.twice }), work.outside > 0 && work.outside < n && t('hierarchy.outsideCount', { count: work.outside }),
      flat && work.projects.length > 1 && t('hierarchy.group')),
    actions: [seeAll(t)],
  }
}

/** Something above projects: who, or which project, holds the most of what is under it. */
function stopWords(work, id, { t, types }) {
  const place = work.place(id), [name] = fit(place.name), rows = work.rowsUnder(id), tasks = work.under(id), late = lateOf(tasks)
  const busy = work.nextUnder(id).filter(x => x.count), [first, second] = busy, held = busy.reduce((n, x) => n + x.count, 0)
  const people = new Set(rows.flatMap(row => row.routes.flatMap(way => (way.path.includes(id) ? way.path.slice(way.path.indexOf(id) + 1) : []))).filter(x => work.place(x).type === 'identity')).size
  const projects = rows.filter(row => row.project).length, own = work.byId.get(id)?.tasks.length || 0
  const failed = rows.reduce((n, row) => n + row.failedClosed, 0)
  const title = () => {
    if (!tasks.length) return t('hierarchy.stop.idle', { name })
    if (!busy.length) return t('hierarchy.stop.outside', { name })
    const [whose, other] = fit(place.name, work.place(first.id).name), values = { name: whose, other }, who = work.place(first.id).type === 'identity' ? 'With' : ''
    if (busy.length === 1 && held === tasks.length) return t(`hierarchy.stop.all${who}`, values)
    if (first.count / tasks.length >= NEARLY) return t(`hierarchy.stop.nearly${who}`, values)
    if (first.count / tasks.length > 0.5) return t(`hierarchy.stop.most${who}`, values)
    return first.count >= (second?.count || 0) * 1.3 ? t(`hierarchy.stop.more${who}`, values) : t('hierarchy.stop.even', { name })
  }
  const up = rows.flatMap(row => row.routes).find(way => way.path.includes(id)), above = up?.path[up.path.indexOf(id) - 1]
  return {
    tag: kindName(place.type, { t, types }), path: above && work.place(above).name, title: title(),
    line: together(t,
      projects > 0 && (people ? t('hierarchy.has.both', { projects: t('hierarchy.has.projects', { count: projects }), people: t('hierarchy.has.people', { count: people }) }) : t('hierarchy.has.only', { projects: t('hierarchy.has.projects', { count: projects }) })),
      own > 0 && t('hierarchy.outsideCount', { count: own }),
      !tasks.length && failed > 0 && t('hierarchy.body.failed', { count: failed }),
      late > 0 && t('hierarchy.lateIn', { count: late, days: t('hierarchy.days', { count: oldestOf(tasks) }) })),
    actions: [{ to: nodeHref(place, types), label: openLabel(place.type, t) }],
  }
}

function placeWords(work, id, { t, types }) {
  const place = work.place(id), [name] = fit(place.name), open = place.tasks.length
  if (id === INBOX) return { tag: t('hierarchy.tag.loose'), title: t('hierarchy.inbox', { count: open }), line: t('hierarchy.inboxLine'), actions: [{ to: '/explorer?type=task&loose=1', label: t('hierarchy.inboxSee') }] }
  const ways = place.routes.filter(way => way.path.length), inherited = place.inside && work.byId.get(place.inside).routes.map(way => way.path.join('/'))
  // The stops it is under itself, and not by way of the project it is inside.
  const own = ways.filter(way => !inherited?.includes(way.path.join('/')))
  const filed = [...new Set([...(place.inside ? [place.inside] : []), ...own.filter(way => !way.owned).map(way => way.path.at(-1))])]
  const whose = [...new Set(own.filter(way => way.owned).map(way => way.path.at(-1)))]
  const title = () => {
    if (filed.length + whose.length > 2) return t('hierarchy.is.many', { name, count: filed.length + whose.length })
    const [short, first, second] = fit(place.name, ...[...filed, ...whose].map(x => work.place(x).name))
    if (filed.length === 2) return t('hierarchy.is.two', { name: short, first, second })
    if (filed.length && whose.length) return t('hierarchy.is.both', { name: short, first, second })
    if (filed.length) return t('hierarchy.is.under', { name: short, other: first })
    if (whose.length === 2) return t('hierarchy.is.ownedTwo', { name: short, first, second })
    if (whose.length) return t('hierarchy.is.owned', { name: short, other: first })
    if (!place.goals.length) return t('hierarchy.is.nobody', { name })
    const [mine, goal] = fit(place.name, place.goals[0])
    return t('hierarchy.is.goal', { name: mine, goal })
  }
  const body = () => {
    if (!place.total) return t('hierarchy.body.none')
    if (open === place.total) return t('hierarchy.body.all', { count: open })
    const failed = place.failedClosed
    if (failed === place.total) return t('hierarchy.body.allFailed', { count: failed })
    return together(t, open ? t('hierarchy.body.some', { open, total: t('hierarchy.body.tasks', { count: place.total }) }) : t('hierarchy.body.closed', { count: place.total }), failed > 0 && t('hierarchy.body.failed', { count: failed }))
  }
  const inside = work.under(id).length - open, oldest = oldestOf(place.tasks), kids = place.kids
  const loose = !filed.length && !whose.length
  return {
    tag: loose ? t('hierarchy.tag.loose') : kindName(place.type, { t, types }), title: title(),
    line: together(t,
      body(),
      inside > 0 && (kids.length === 1 ? t('hierarchy.body.in', { count: inside, name: brief(kids[0].name) }) : t('hierarchy.body.inMany', { count: inside, places: kids.length })),
      oldest > 0 && t('hierarchy.oldest', { days: t('hierarchy.days', { count: oldest }) }),
      place.decisions > 0 && t('hierarchy.decisions', { count: place.decisions })),
    actions: [
      { to: nodeHref(place, types), label: openLabel(place.type, t) },
      !filed.length && whose.length === 1 && { file: { id, under: whose[0] }, label: t('hierarchy.file.there') },
      // With nobody to put it under, the first thing is somebody.
      loose && (work.holders.length ? { choose: { id, among: work.holders }, label: t('hierarchy.file.somewhere') } : { to: '/identities', label: t('hierarchy.file.nobody') }),
    ].filter(Boolean),
  }
}

/** The plate over the first picture. `name` is the focus, when the app is narrowed to one. */
export function whereWords(work, at, ctx) {
  if (isBare(work)) return bareWords(work, ctx)
  if (at) return work.isStation(at) ? stopWords(work, at, ctx) : placeWords(work, at, ctx)
  // Narrowed to one place, everything is that place: say how the work under it is split.
  return ctx.focusId && work.isStation(ctx.focusId) ? { ...stopWords(work, ctx.focusId, ctx), actions: [seeAll(ctx.t)] } : allWords(work, ctx)
}
/** One project and nothing above it is no picture, and neither is no unfinished work. */
export const isBare = work => !work.total || (work.rows.length === 1 && !work.homes)

/** The plate over the second picture: the task picked out, or the one that holds up most. */
export function waitWords(waits, id, chosen, { t }) {
  if (!waits.tasks.size) return { tag: t('hierarchy.tag.none'), title: t('hierarchy.wait.none'), line: t('hierarchy.wait.noneLine') }
  const task = waits.tasks.get(id), [name] = fit(task.title), wait = waits.before(id), free = waits.frees(id).length
  const actions = [{ to: taskHref(task), label: t('hierarchy.wait.open') }], where = task.project?.name
  // Tasks that a share link does not show count with the rest, and are said apart.
  const needs = waits.needs(id).size, needed = waits.needed(id).size, waiting = wait.size + needs, held = waits.after(id).size + needed
  const apart = (count, total) => count > 0 && count < total && t('hierarchy.wait.unshared', { count, total })
  if (waiting) {
    // One that itself waits for something out there is not where to start.
    const firsts = waits.first.filter(x => wait.has(x) && !waits.tasks.get(x).needs.length), titles = firsts.map(x => brief(waits.tasks.get(x).title))
    // A failed one is where to begin again, and is not one that can just be started.
    const ready = firsts.filter(x => !waits.tasks.get(x).failed).length
    return {
      tag: t('hierarchy.tag.waits'), path: where, title: t(needs === waiting ? 'hierarchy.wait.forUnshared' : 'hierarchy.wait.for', { name, count: waiting }),
      // First, so that "it" can only be the task in the headline.
      line: together(t,
        held > 0 && t('hierarchy.wait.also', { count: held }),
        !firsts.length ? null : firsts.length === 1 ? t('hierarchy.wait.first', { name: titles[0] }) : firsts.length === 2 ? t('hierarchy.wait.either', { first: titles[0], second: titles[1] }) : ready > 0 && t('hierarchy.wait.several', { count: ready }),
        apart(needs, waiting)),
      actions,
    }
  }
  return {
    tag: t(chosen && !task.failed ? 'hierarchy.tag.free' : 'hierarchy.tag.held'), path: where, title: t(needed && needed === held ? 'hierarchy.wait.holdsUnshared' : 'hierarchy.wait.holds', { name, count: held }),
    line: together(t,
      task.failed ? t('hierarchy.wait.failed') : task.late ? t('hierarchy.wait.startLate', { days: t('hierarchy.days', { count: task.late }) }) : t('hierarchy.wait.start'),
      free > 0 && t('hierarchy.wait.frees', { count: free }),
      apart(needed, held)),
    actions,
  }
}
