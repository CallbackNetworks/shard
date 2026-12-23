import { describe, expect, it } from 'vitest'
import { agentShare, clockOf, dueToday, orderGroups, shorten } from '../bulletin'
import { hoursOpen, nightLanes, openAt, pack } from '../nightLanes'

const story = (id, group, extra = {}) => ({ id, group, title: `Task ${id}`, kind: 'updated', at: '2026-12-22T08:00:00Z', ...extra })

describe('shorten', () => {
  it('drops a project in brackets and never cuts inside a word', () => {
    expect(shorten('[Demo] Rotate the staging tokens')).toBe('Rotate the staging tokens')
    expect(shorten('Add retry queue for failed payment webhooks', 30)).toBe('Add retry queue for failed…')
  })
  it('cuts a title with no spaces where it must', () => {
    expect(shorten('行動版設定頁的無障礙檢查與對比修正以及其他', 10)).toBe('行動版設定頁的無障礙…')
  })
})

describe('orderGroups', () => {
  const many = [...Array(9)].map((_, i) => story(`n${i}`, 'needs_you')).concat([...Array(20)].map((_, i) => story(`f${i}`, 'finished')))
  it('shows everything on an ordinary night, in the order that matters', () => {
    const g = orderGroups([story('c', 'changed'), story('n', 'needs_you'), story('f', 'finished')])
    expect(g.map(x => [x.key, x.shown.length, x.rest])).toEqual([['needs_you', 1, 0], ['finished', 1, 0], ['changed', 1, 0]])
  })
  it('never folds what needs you, however many there are', () => {
    const [needs, finished] = orderGroups(many)
    expect([needs.shown.length, needs.rest]).toEqual([9, 0])
    expect([finished.shown.length, finished.rest, finished.total]).toEqual([3, 17, 20])
  })
})

describe('clockOf', () => {
  const now = new Date(2026, 11, 22, 10, 5)
  it('is a time for the last night and a date for anything older', () => {
    expect(clockOf(new Date(2026, 11, 21, 18, 41), 'en', now)).toBe('18:41')
    expect(clockOf(new Date(2026, 11, 12, 18, 41), 'en', now)).toBe('Dec 12')
  })
})

it('agentShare says nothing about days in which nothing was finished', () => {
  expect(agentShare([{ you: 1, agents: 3 }])).toBe(75)
  expect(agentShare([{ you: 0, agents: 0 }])).toBeNull()
})

it('dueToday is the open work of the reader\'s own day', () => {
  const now = new Date(2026, 11, 22, 10)
  const at = (d, h) => new Date(2026, 11, d, h).toISOString()
  const tasks = [
    { id: 'late', due_date: at(22, 18), status: 'todo' }, { id: 'early', due_date: at(22, 9), status: 'todo' },
    { id: 'done', due_date: at(22, 12), status: 'done' }, { id: 'tomorrow', due_date: at(23, 9), status: 'todo' }, { id: 'none', status: 'todo' },
  ]
  expect(dueToday([{ id: 'p', tasks }], now).map(t => t.id)).toEqual(['early', 'late'])
})

describe('nightLanes', () => {
  const start = Date.UTC(2026, 11, 21, 18), end = start + 16 * 3600e3
  const h = n => new Date(start + n * 3600e3).toISOString()
  const base = { start, end, width: 1000, named: new Set() }
  const bar = (id, a, b, name = 'claude') => ({ name, subject_id: id, start: h(a), end: h(b), open: false })

  it('gives each agent its lane, and CI and automation theirs', () => {
    const lanes = nightLanes({
      ...base, work: [bar('a', 1, 5), bar('b', 2, 3, 'codex')],
      events: [{ id: 'e', hand: 'ci', subject_id: 'a', at: h(6), status: 'failed' }],
      stories: [story('a', 'finished'), story('l', 'needs_you', { kind: 'late', at: h(8) })],
    })
    expect(lanes.map(l => [l.hand, l.name])).toEqual([['agent', 'claude'], ['agent', 'codex'], ['ci', ''], ['automation', '']])
    expect(lanes[2].tracks[0][0].tone).toBe('failed')
    expect(lanes[3].tracks[0][0].tone).toBe('late')
  })

  it('never lets a name lie over the next bar', () => {
    const lanes = nightLanes({ ...base, work: [bar('a', 1, 1.5), bar('b', 1.8, 9)], stories: [story('a', 'finished', { title: 'A name far longer than its bar' }), story('b', 'open')] })
    const spans = lanes[0].tracks.map(t => t.map(i => [i.x, i.y]))
    for (const track of spans) for (let i = 1; i < track.length; i++) expect(track[i][0]).toBeGreaterThanOrEqual(track[i - 1][1])
    expect(lanes[0].tracks).toHaveLength(2)
  })

  it('names on a crowded night only what matters, what is long, and what failed', () => {
    const work = [...Array(24)].map((_, i) => bar(`t${i}`, i % 12, (i % 12) + 1)).concat(bar('long', 0, 15))
    const lanes = nightLanes({
      ...base, work, named: new Set(['t3']),
      events: [{ id: 'e', hand: 'ci', subject_id: 't9', at: h(6), status: 'failed', title: 'Broken one' }],
      stories: work.map(w => story(w.subject_id, 'finished')),
    })
    const named = lanes[0].tracks.flat().filter(i => i.name).map(i => i.id).sort()
    expect(named).toEqual(['long', 't3'])
    expect(lanes[1].tracks[0][0].name).toBe('Task t9')
  })

  it('keeps marks that would touch on tracks of their own', () => {
    const ev = (id, at) => ({ id: `e${id}`, hand: 'ci', subject_id: id, at: h(at), status: 'failed', title: `Check ${id}` })
    const [ci] = nightLanes({ ...base, events: [ev('a', 5), ev('b', 5.05), ev('c', 12)] })
    expect(ci.tracks.map(t => t.map(i => i.id))).toEqual([['a', 'c'], ['b']])
  })

  it('says what was open at a moment, and for how long in all', () => {
    const work = [bar('a', 1, 5), bar('b', 3, 6), bar('c', 8, 9)]
    expect(openAt(work, h(4))).toEqual([{ name: 'claude', ids: ['a', 'b'] }])
    expect(openAt(work, h(7))).toEqual([])
    expect(hoursOpen(work, 'claude')).toBeCloseTo(6)
  })
})

it('pack uses the first track with room', () => {
  expect(pack([{ id: 1, x: 0, y: 4 }, { id: 2, x: 5, y: 6 }, { id: 3, x: 2, y: 9 }]).map(t => t.map(i => i.id))).toEqual([[1, 2], [3]])
})
