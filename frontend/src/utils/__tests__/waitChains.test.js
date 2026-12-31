import { describe, expect, it } from 'vitest'
import { layoutWaits, readWaits, waitColumns, waitList } from '../waitChains'

const NOW = new Date('2026-12-24T12:00:00Z')
const TYPES = new Map([
  ['project', { roles: ['container'] }], ['identity', { roles: ['container'] }], ['repository', { roles: ['container'] }], ['task', { roles: ['task'] }],
])

/** `a<b` reads "b waits for a". */
function graph(waits, { status = {}, due = {}, homes = {}, projects = ['p'], extra = [] } = {}) {
  const ids = [...new Set(waits.split(' ').flatMap(w => w.split('<')))]
  const nodes = [
    ...projects.map(p => ({ id: p.split(':')[0], type: 'project', title: p, status: p.split(':')[1] || 'active' })),
    ...ids.map(id => ({ id, type: 'task', title: id, status: status[id] || 'todo', due_date: due[id] || null })),
    ...extra.map(([id, type]) => ({ id, type, title: id })),
  ]
  const edges = [
    ...waits.split(' ').map(w => { const [first, then] = w.split('<'); return { source_id: then, target_id: first, rel_type: 'depends_on' } }),
    ...ids.map(id => ({ source_id: homes[id] || 'p', target_id: id, rel_type: 'contains' })),
    ...extra.filter(x => x[2]).map(([id, , home]) => ({ source_id: home, target_id: id, rel_type: 'contains' })),
  ]
  return { nodes, edges }
}
const read = (waits, more, opts) => readWaits(graph(waits, more), TYPES, { now: NOW, ...opts })

describe('readWaits', () => {
  it('orders tasks by what has to come first', () => {
    const w = read('a<b b<c a<d')
    expect(w.first).toEqual(['a'])
    expect([...w.after('a')].sort()).toEqual(['b', 'c', 'd'])
    expect([...w.before('c')].sort()).toEqual(['a', 'b'])
    expect(w.depthOf('c')).toBe(2)
  })

  it('stops waiting once the one before is done, and not when it failed', () => {
    expect(read('a<b', { status: { a: 'done' } }).tasks.size).toBe(0)
    const w = read('a<b', { status: { a: 'failed' } })
    expect(w.tasks.get('a').failed).toBe(true)
    // What is closed itself waits for nothing.
    expect(read('a<b', { status: { b: 'done' } }).tasks.size).toBe(0)
  })

  it('has a beginning even when tasks were made to wait for each other', () => {
    const w = read('a<b b<c c<a x<x')
    expect(w.first).toHaveLength(1)
    expect(w.tasks.size).toBe(3)
  })

  it('knows what finishing one task alone sets free', () => {
    const w = read('a<b c<b a<d')
    expect(w.frees('a')).toEqual(['d'])
  })

  it('puts the chain that holds up the most first, then the latest', () => {
    const w = read('a<b x<y y<z k<l', { due: { k: '2026-12-01T00:00:00Z' } })
    expect(w.chains).toEqual(['x', 'k', 'a'])
    expect(w.tasks.get('k').late).toBe(23)
  })

  it('leaves out what is in an archived project', () => {
    expect(read('a<b', { projects: ['p:archived'] }).tasks.size).toBe(0)
  })

  it('keeps whole chains that touch the focus', () => {
    const w = read('a<b b<c x<y', { projects: ['p', 'q', 'r'], homes: { a: 'q', x: 'r', y: 'r' } }, { keep: new Set(['p']) })
    expect([...w.tasks.keys()].sort()).toEqual(['a', 'b', 'c'])
    expect(w.chains).toEqual(['a'])
  })

  it('opens a task where it is a row', () => {
    const w = read('a<b', { homes: { a: 'repo' }, extra: [['repo', 'repository', 'p']] })
    expect(w.tasks.get('a')).toMatchObject({ project: { id: 'p' }, nested: true, held_in: { id: 'repo' } })
    expect(w.tasks.get('b')).toMatchObject({ project_id: 'p', nested: false })
  })
})

describe('waitList', () => {
  it('has each task once, under the first it waits for, and names the rest', () => {
    const rows = waitList(read('a<b a<c b<d c<d'))
    expect(rows.map(r => [r.id, r.depth])).toEqual([['a', 0], ['b', 1], ['d', 2], ['c', 1]])
    expect(rows.at(-1).also).toEqual(['d'])
  })
})

describe('waits that lead out of a share link', () => {
  const across = (waits, unshared, more) => {
    const slice = graph(waits, more)
    for (const node of slice.nodes) if (unshared[node.id]) node.unshared = { waits_for: [], waited_by: [], ...unshared[node.id] }
    return readWaits(slice, TYPES, { now: NOW })
  }
  const done = { x: 'done', y: 'done' }

  it('takes in a task that waits only for something out there, or holds only that up', () => {
    const w = across('x<y a<a b<b', { a: { waits_for: [1] }, b: { waited_by: [2, 3] } }, { status: done })
    expect(w.tasks.size).toBe(2)
    // The one that holds up more comes first, as with work that is shown.
    expect(w.first).toEqual(['b', 'a'])
    expect([w.needs('a').size, w.needed('a').size, w.needs('b').size, w.needed('b').size]).toEqual([1, 0, 0, 2])
  })

  it('counts one task out there once, however many of a chain wait for it', () => {
    const w = across('a<b b<c', { a: { waits_for: [1] }, b: { waits_for: [1, 2] }, c: { waited_by: [3] } })
    expect(w.needs('a').size).toBe(1)
    expect(w.needs('c').size).toBe(2)
    expect(w.needed('a').size).toBe(1)
  })

  it('sets nothing free that something out there still holds', () => {
    expect(across('a<b a<c', { b: { waits_for: [1] } }).frees('a')).toEqual(['c'])
  })

  it('asks nothing of finished work, and lets failed work wait for nothing', () => {
    expect(across('x<y', { x: { waited_by: [1] }, y: { waits_for: [2] } }, { status: done }).tasks.size).toBe(0)
    expect(across('x<y a<a', { a: { waits_for: [1] } }, { status: { ...done, a: 'failed' } }).tasks.size).toBe(0)
    expect(across('x<y a<a', { a: { waited_by: [1] } }, { status: { ...done, a: 'failed' } }).tasks.size).toBe(1)
    expect(across('x<y a<a', { a: { waits_for: [1] } }, { status: done, projects: ['p:archived'] }).tasks.size).toBe(0)
  })
})

describe('layoutWaits', () => {
  const lay = (w, more = {}) => {
    const col = waitColumns(w, 1150)
    return layoutWaits(w, { heights: new Map([...w.tasks.keys()].map(id => [id, 40])), col, floor: 830, over: 520, plate: 460, ...more })
  }

  it('draws a line for every task that waits, from the one before it', () => {
    const w = read('a<b b<c a<d'), plan = lay(w)
    expect(plan.nodes).toHaveLength(4)
    // Out of `a` go the lines of b, of c by way of b, and of d.
    expect(plan.strands.filter(x => x.from === 'a').map(x => x.id).sort()).toEqual(['b', 'c', 'd'])
    expect(plan.strands.filter(x => x.end).map(x => x.id).sort()).toEqual(['b', 'c', 'd'])
  })

  it('keeps names apart in every column', () => {
    const w = read('a<b a<c a<d a<e b<f c<f x<y y<z'), plan = lay(w)
    for (const one of plan.nodes) for (const two of plan.nodes) if (one !== two && one.x === two.x) expect(Math.abs(one.y - two.y)).toBeGreaterThanOrEqual(40)
  })

  it('counts what does not fit, shows it on request, and always shows the chosen one', () => {
    const w = read(Array.from({ length: 40 }, (_, i) => `a${i}<b${i}`).join(' ')), plan = lay(w)
    expect(plan.left).toBeGreaterThan(0)
    const hidden = [...w.tasks.keys()].find(id => !plan.nodes.some(n => n.id === id))
    expect(lay(w, { chosen: hidden }).nodes.some(n => n.id === hidden)).toBe(true)
    expect(lay(w, { page: 1 }).start).not.toBe(plan.start)
  })

  it('goes on to the end, a page at a time', () => {
    const w = read(Array.from({ length: 40 }, (_, i) => `a${i}<b${i}`).join(' ')), seen = new Set(), lefts = []
    for (let page = 0, left = 1; left; page++) {
      const plan = lay(w, { page })
      plan.nodes.forEach(n => seen.add(n.id))
      lefts.push(left = plan.left)
      expect(lefts.length).toBeLessThan(20)
    }
    expect(seen.size).toBe(80)
    expect(lefts).toEqual([...new Set(lefts)].sort((a, b) => b - a))
  })

  it('uses the side of the page when every chain would fit over the words', () => {
    const w = read('a<b b<c x<y'), plan = lay(w), at = id => plan.nodes.find(n => n.id === id)
    expect(at('x').x).toBeGreaterThan(480)
    expect(at('x').y).toBeGreaterThan(500)
  })

  it('leaves a chain that is too long or too tall to a list', () => {
    expect(waitColumns(read('a<b b<c c<d d<e e<f f<g'), 1150)).toBeNull()
    expect(lay(read(Array.from({ length: 30 }, (_, i) => `a<b${i}`).join(' ')))).toBeNull()
  })
})
