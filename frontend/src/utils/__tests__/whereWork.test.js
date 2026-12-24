import { describe, expect, it } from 'vitest'
import { INBOX, litBy, readWork, rowsFor } from '../whereWork'
import { layoutWhere, listRows } from '../whereLayout'
import { deriveCommandCenter } from '../commandCenter'

const NOW = new Date('2026-12-24T12:00:00Z')
const TYPES = new Map([
  ['organization', { key: 'organization', roles: ['container'] }],
  ['identity', { key: 'identity', roles: ['container'] }],
  ['project', { key: 'project', roles: ['container'] }],
  ['goal', { key: 'goal', roles: ['container'] }],
  ['repository', { key: 'repository', roles: ['container'] }],
  ['task', { key: 'task', roles: ['task'] }],
  ['ticket', { key: 'ticket', roles: ['task'] }],
  ['decision', { key: 'decision', roles: [] }],
])

/** `a>b` files b under a; `a~b` says b is a's; a task is `id:status:due`. */
function graph(types, links, tasks = {}) {
  const nodes = Object.entries(types).flatMap(([type, ids]) => ids.split(' ').filter(Boolean).map(id => {
    const [name, status] = id.split(':')
    return { id: name, type, title: name, status: status || null }
  }))
  const edges = links.split(' ').filter(Boolean).map(link => {
    const [, a, how, b] = link.match(/^([^>~]+)([>~])(.+)$/)
    return { source_id: a, target_id: b, rel_type: how === '>' ? 'contains' : 'owns' }
  })
  for (const [home, list] of Object.entries(tasks)) {
    for (const task of list.split(' ')) {
      const [id, status = 'todo', due] = task.split(':')
      if (!nodes.some(n => n.id === id)) nodes.push({ id, type: 'task', title: id, status, due_date: due ? `${due}T00:00:00Z` : null })
      if (home !== '-') edges.push({ source_id: home, target_id: id, rel_type: 'contains' })
    }
  }
  return { nodes, edges }
}
const read = (types, links, tasks, more) => readWork(graph(types, links, tasks), TYPES, { now: NOW, ...more })
const paths = (work, id) => work.byId.get(id).routes.map(way => `${way.path.join('/')}${way.owned ? '~' : ''}`)

describe('readWork', () => {
  it('counts a task with everything under it once, as every other page does', () => {
    const work = read({ project: 'p' }, 'a>sub', { p: 'a b:done c:failed', a: 'sub:todo:2026-12-20' })
    const p = work.byId.get('p')
    expect(p.tasks.map(t => t.id)).toEqual(['a'])
    // The late subtask makes the task over it late, by the subtask's own date.
    expect(p.tasks[0].late).toBe(4)
    expect([p.total, p.failed, p.failedClosed, work.total]).toEqual([3, 1, 1, 1])
  })

  it('has the same unfinished, late and failed tasks as the Overview', () => {
    const slice = graph({ identity: 'ann', project: 'p q', repository: 'repo' }, 'ann>p ann~q q>repo a>sub c>bad', {
      p: 'a b:done c d:failed', a: 'sub:todo:2026-12-20', c: 'bad:failed', q: 'e:in_progress:2026-12-01', repo: 'f g:todo:2026-12-10',
    })
    const work = readWork(slice, TYPES, { now: NOW })
    const row = id => { const n = slice.nodes.find(x => x.id === id), up = slice.edges.find(e => e.target_id === id && slice.nodes.find(x => x.id === e.source_id).type === 'task'); return { ...n, parent_id: up?.source_id || null } }
    const rows = ids => ids.split(' ').map(row)
    const overview = deriveCommandCenter([
      { id: 'p', name: 'p', status: 'active', tasks: rows('a b c d sub bad'), nested_tasks: [] },
      { id: 'q', name: 'q', status: 'active', tasks: rows('e'), nested_tasks: rows('f g') },
    ], NOW)
    const open = overview.units.filter(unit => unit.open), mine = work.rows.flatMap(r => r.tasks), ids = list => list.map(x => x.id).sort()
    expect(ids(mine)).toEqual(ids(open))
    expect(ids(mine.filter(x => x.late))).toEqual(ids(open.filter(x => x.reason === 'overdue')))
    expect(work.total).toBe(open.length)
  })

  it('says a task is failed when something under it failed, and that it is still open', () => {
    const work = read({ project: 'p' }, '', { p: 'a', a: 'sub:failed' })
    expect(work.byId.get('p')).toMatchObject({ failed: 1, failedClosed: 0 })
    expect(work.byId.get('p').tasks[0]).toMatchObject({ late: null, failed: true })
  })

  it('files a project where it is contained, and marks one that is only owned', () => {
    const work = read({ organization: 'org', identity: 'ann bob', project: 'p q' }, 'org>ann org>bob ann>p bob~q', { p: 'a', q: 'b' })
    expect(paths(work, 'p')).toEqual(['org/ann'])
    expect(paths(work, 'q')).toEqual(['org/bob~'])
  })

  it('draws one place once when it is both owned and filed there', () => {
    const work = read({ identity: 'ann', project: 'p' }, 'ann>p ann~p', { p: 'a' })
    expect(paths(work, 'p')).toEqual(['ann'])
  })

  it('does not count the organization again for a project filed under a persona in it', () => {
    const work = read({ organization: 'org', identity: 'ann', project: 'p' }, 'org>ann org>p ann>p', { p: 'a' })
    expect(paths(work, 'p')).toEqual(['org/ann'])
  })

  it('keeps both ways down to a project in two places, and counts its tasks once above', () => {
    const work = read({ organization: 'org', identity: 'ann bob', project: 'p' }, 'org>ann org>bob ann>p bob>p', { p: 'a b' })
    expect(paths(work, 'p')).toEqual(['org/ann', 'org/bob'])
    expect([work.under('ann').length, work.under('bob').length, work.under('org').length, work.twice]).toEqual([2, 2, 2, 2])
  })

  it('reads the owner after the place it is filed', () => {
    const work = read({ identity: 'ann bob', project: 'p' }, 'bob~p ann>p', { p: 'a' })
    expect(paths(work, 'p')).toEqual(['ann', 'bob~'])
  })

  it('puts a project inside a project under it, and a container inside one too', () => {
    const work = read({ identity: 'ann', project: 'p sub', repository: 'repo empty' }, 'ann>p p>sub p>repo p>empty', { p: 'a', sub: 'b', repo: 'c' })
    expect(work.byId.get('sub').inside).toBe('p')
    expect(work.byId.get('repo').inside).toBe('p')
    expect(paths(work, 'sub')).toEqual(['ann'])
    // A container with nothing in it is not a place work is.
    expect(work.has('empty')).toBe(false)
    expect(work.under('p')).toHaveLength(3)
  })

  it('is no place for a goal: it keeps score', () => {
    const work = read({ goal: 'g', project: 'p' }, 'g>p', { p: 'a' })
    expect(paths(work, 'p')).toEqual([''])
    expect(work.byId.get('p').goals).toEqual(['g'])
    expect(work.homes).toBe(false)
  })

  it('leaves out an archived project and its tasks, but not one inside a standing project', () => {
    const work = read({ project: 'p old:archived in:archived' }, 'p>in', { p: 'a', old: 'b', in: 'c' })
    expect(work.rows.map(r => r.id).sort()).toEqual(['in', 'p'])
    expect(work.total).toBe(2)
    // Its tasks were put away with it: they are not loose ones.
    expect(work.byId.has(INBOX)).toBe(false)
  })

  it('names tasks no project holds, with a place over them or without one', () => {
    const work = read({ identity: 'ann', project: 'p' }, 'ann>p', { p: 'a', ann: 'b', '-': 'c d:done' })
    expect(paths(work, 'ann')).toEqual(['ann'])
    expect(work.isStation('ann')).toBe(true)
    expect(work.byId.get(INBOX).tasks.map(t => t.id)).toEqual(['c'])
    expect([work.under('ann').length, work.outside, work.total]).toEqual([2, 2, 3])
  })

  it('takes a task-like custom type for a task', () => {
    const slice = graph({ project: 'p', ticket: 't' }, 'p>t')
    expect(readWork(slice, TYPES, { now: NOW }).total).toBe(1)
  })

  it('counts the decisions a place holds', () => {
    const work = read({ project: 'p', decision: 'd e' }, 'p>d p>e', { p: 'a' })
    expect(work.byId.get('p').decisions).toBe(2)
  })

  it('starts at the focus, and shows only what is under it', () => {
    const types = { organization: 'org', identity: 'ann bob', project: 'p q r' }, links = 'org>ann org>bob ann>p bob>q ann~r'
    const work = read(types, links, { p: 'a', q: 'b', r: 'c' }, { focusId: 'ann' })
    expect(work.rows.map(r => r.id).sort()).toEqual(['p', 'r'])
    expect(paths(work, 'p')).toEqual(['ann'])
    expect(work.has('org')).toBe(false)
  })

  it('lets a goal be the top while the app is focused on it', () => {
    const work = read({ goal: 'g', identity: 'ann', project: 'p q' }, 'g>p ann>p ann>q', { p: 'a', q: 'b' }, { focusId: 'g' })
    expect(work.rows.map(r => r.id)).toEqual(['p'])
    expect(paths(work, 'p')).toEqual(['g'])
  })

  it('survives a slice that is cut short', () => {
    const slice = graph({ project: 'p' }, 'p>gone nobody>p', { p: 'a' })
    expect(readWork(slice, TYPES, { now: NOW }).total).toBe(1)
    expect(readWork(undefined, new Map()).rows).toEqual([])
  })

  it('ranks the tops and what is right under one by the work in them', () => {
    const work = read({ organization: 'org', identity: 'ann bob', project: 'p q r' }, 'org>ann org>bob ann>p bob>q org>r', { p: 'a', q: 'b c', r: 'd', '-': 'e' })
    expect(work.tops().map(x => [x.id, x.count])).toEqual([['org', 4], [INBOX, 1]])
    expect(work.nextUnder('org').map(x => [x.id, x.count])).toEqual([['bob', 2], ['ann', 1], ['r', 1]])
  })
})

describe('rowsFor', () => {
  const many = (n, prefix = 'p') => Array.from({ length: n }, (_, i) => `${prefix}${i}`)
  const wide = () => read({ identity: 'ann', project: many(12).join(' ') }, many(12).map(p => `ann>${p}`).join(' '), Object.fromEntries(many(9).map((p, i) => [p, many(9 - i, `${p}t`).join(' ')])))

  it('puts the heaviest first and folds what has nothing unfinished', () => {
    const rows = rowsFor(wide())
    expect(rows[0].row.id).toBe('p0')
    expect(rows.at(-1)).toMatchObject({ idle: true, tasks: [] })
    expect(rows.at(-1).fold).toHaveLength(3)
  })

  it('folds the smallest when there are too many, and never loses a task', () => {
    const rows = rowsFor(wide(), { budget: 5 })
    expect(rows).toHaveLength(5)
    expect(rows.reduce((n, r) => n + r.tasks.length, 0)).toBe(45)
  })

  it('leaves a group that was opened alone, and keeps the chosen row out of the fold', () => {
    expect(rowsFor(wide(), { budget: 5, open: 'ann' })).toHaveLength(12)
    expect(rowsFor(wide(), { budget: 5, chosen: 'p8' }).some(r => r.row?.id === 'p8')).toBe(true)
    expect(rowsFor(wide(), { chosen: 'p11' }).some(r => r.row?.id === 'p11')).toBe(true)
  })

  it('draws every row that has work, wherever its parent stands', () => {
    const work = read({ identity: 'ann bob', project: 'p sub' }, 'ann>p bob>sub p>sub', { p: 'a', sub: 'b' })
    expect(rowsFor(work).map(r => r.row.id).sort()).toEqual(['p', 'sub'])
  })
})

describe('litBy', () => {
  const work = read({ organization: 'org', identity: 'ann bob', project: 'p q' }, 'org>ann org>bob ann>p bob>p bob>q', { p: 'a', q: 'b' })
  it('lights a station with what is under it, and the way down to it', () => {
    const lit = litBy(work, 'ann')
    expect([...lit.rows]).toEqual(['p'])
    expect([...lit.stops].sort()).toEqual(['ann', 'org'])
    const row = { row: work.byId.get('p') }
    expect([lit.way(row, ['org', 'ann']), lit.way(row, ['org', 'bob'])]).toEqual([true, false])
  })
  it('lights every way down to a project', () => {
    expect([...litBy(work, 'p').stops].sort()).toEqual(['ann', 'bob', 'org', 'p'])
    expect(litBy(work, 'gone')).toBeNull()
  })
})

describe('layoutWhere', () => {
  const words = { name: r => (r.fold ? 80 : r.row.name.length * 8), tail: () => 60, stop: () => 90, none: 120, ends: id => /^w/.test(id) }
  const box = { width: 1150, height: 900, plate: 460, over: 520, words }
  const people = Array.from({ length: 8 }, (_, i) => `w${i}`)
  const work = read(
    { organization: 'org', identity: people.join(' '), project: people.map(w => `${w}p ${w}q`).join(' ') },
    people.map(w => `org>${w} ${w}>${w}p ${w}~${w}q`).join(' ') + ' w0>w1p',
    Object.fromEntries(people.flatMap((w, i) => [[`${w}p`, Array.from({ length: 3 + i }, (_, k) => `${w}a${k}`).join(' ')], [`${w}q`, `${w}b`]])),
  )

  it('draws one line for every task on every way to it', () => {
    const plan = layoutWhere(work, box), lines = d => (d.match(/M/g) || []).length
    expect(plan.rows.reduce((n, r) => n + r.ends.length, 0)).toBe(work.total)
    expect(plan.strands.reduce((n, x) => n + lines(x.d), 0)).toBe(work.total + work.twice)
    // The last stretch of the owned ones is a path of its own, to be dashed.
    expect(plan.strands.reduce((n, x) => n + lines(x.dashed.join('')), 0)).toBe(8)
  })

  it('keeps every row apart and inside the page', () => {
    const plan = layoutWhere(work, box), ys = plan.rows.map(r => r.y)
    ys.slice(1).forEach((y, i) => expect(y - ys[i]).toBeGreaterThan(20))
    expect(ys[0]).toBeGreaterThan(80)
    expect(ys.at(-1)).toBeLessThan(900 - 60)
  })

  it('keeps stops off the words in the corner', () => {
    const plan = layoutWhere(work, box)
    plan.stops.filter(x => x.x < box.plate).forEach(x => expect(x.y + 24).toBeLessThan(box.over))
    plan.stops.slice(1).forEach(x => { const near = plan.stops.filter(o => o !== x && o.x === x.x); near.forEach(o => expect(Math.abs(o.y - x.y)).toBeGreaterThanOrEqual(24)) })
  })

  it('gives up where there is no room, so the page can draw a list', () => {
    expect(layoutWhere(work, { ...box, width: 320, plate: 300 })).toBeNull()
  })

  it('lists a row under every stop it is filed under', () => {
    const rows = listRows(work)
    expect(rows.filter(r => r.row?.id === 'w1p').map(r => r.copy)).toEqual([0, 1])
    expect(new Set(rows.map(r => r.key)).size).toBe(rows.length)
    expect(rows.flatMap(r => r.stops).filter(x => x.id === 'org')).toHaveLength(1)
    expect(rows.reduce((n, r) => n + r.tasks.length, 0)).toBe(work.total + work.twice)
  })
})
