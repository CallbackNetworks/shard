import { describe, expect, it } from 'vitest'
import { BAD, DAY, HOUR, boardOf, fromSummary, gapsOf, leadOf, readPlace } from '../deliveryStanding'

const NOW = Date.UTC(2026, 11, 24, 12)
let n = 0
// One delivery, `h` hours ago. `landed` is when it finally arrived, in hours ago.
const sent = (h, state = 'ok', ev = 'task.done', why = 'down', landed) => ({
  id: `d${++n}`, ev, at: NOW - h * HOUR, state, why: state === 'ok' ? null : why, tries: 1,
  landed: state === 'ok' ? NOW - (landed ?? h) * HOUR : null,
})
const place = (rows, more = {}) => ({ id: more.id || 'p', name: 'Deploy hook', kind: 'web', events: [], first: null, sent: [...rows].sort((a, b) => a.at - b.at), ...more })
const oks = (from, to, step = 6) => Array.from({ length: Math.floor((from - to) / step) + 1 }, (_, i) => sent(from - i * step))

describe('readPlace', () => {
  it.each([
    ['nothing sent', place([]), 'quiet'],
    ['an email address nothing was sent to', place([], { kind: 'mail' }), 'quiet'],
    ['switched off', place([sent(3, 'gave')], { kind: 'off' }), 'off'],
    ['everything arrived', place(oks(200, 2)), 'fine'],
    ['the newest three did not arrive', place([...oks(200, 30), sent(9, 'gave'), sent(6, 'gave'), sent(3, 'again')]), 'broken'],
    ['two misses half a day apart', place([...oks(200, 40), sent(20, 'gave'), sent(2, 'gave')]), 'broken'],
    ['only the newest did not arrive', place([...oks(200, 12), sent(2, 'again')]), 'last1'],
    ['misses long ago, fine since', place([...oks(200, 100), sent(90, 'gave'), sent(88, 'gave'), ...oks(80, 2)]), 'holes'],
    ['only messages cut off by a restart', place([...oks(200, 100), sent(90, 'cut', 'task.done', 'cut'), ...oks(80, 2)]), 'unsure'],
  ])('%s', (_, p, s) => {
    expect(readPlace(p).s).toBe(s)
  })

  it('says since when and why a place went silent', () => {
    const rows = [...oks(200, 30), sent(9, 'gave', 'task.done', 'key'), sent(6, 'gave', 'task.done', 'key'), sent(3, 'again', 'task.done', 'key')]
    expect(readPlace(place(rows))).toMatchObject({ s: 'broken', since: NOW - 9 * HOUR, why: 'key' })
  })

  it('uses the start of the window when a place was already silent before it', () => {
    const p = place([sent(9, 'gave'), sent(6, 'gave'), sent(3, 'gave')], { first: NOW - 30 * DAY })
    expect(readPlace(p).since).toBe(NOW - 30 * DAY)
  })

  it('does not call a place silent for messages a restart cut off', () => {
    const cut = h => sent(h, 'cut', 'task.done', 'cut')
    expect(readPlace(place([...oks(200, 30), cut(9), cut(6), cut(3)])).s).toBe('unsure')
  })

  it('names the one kind that is refused while the rest arrive', () => {
    const body = h => sent(h, 'gave', 'comment.created', 'body')
    const r = readPlace(place([...oks(200, 2), body(50), body(30), body(10)]))
    expect(r).toMatchObject({ s: 'part', ev: ['comment.created'], why: 'body' })
  })

  it('lets the whole place going silent outweigh one refused kind', () => {
    const body = h => sent(h, 'gave', 'comment.created', 'body')
    const r = readPlace(place([...oks(200, 40), body(90), body(70), body(50), sent(9, 'gave'), sent(6, 'gave'), sent(3, 'gave')]))
    expect(r.s).toBe('broken')
  })

  it('reads a place as back once something sent again got through', () => {
    const rows = [...oks(200, 30), sent(9, 'ok', 'task.done', null, 0.1), sent(6, 'gave'), sent(3, 'gave'), sent(2, 'gave')]
    expect(readPlace(place(rows)).s).toBe('back')
  })

  it('does not say a kind is accepted again when it was never refused', () => {
    const rows = [...oks(200, 100), sent(95, 'ok', 'task.done', null, 0.1), sent(90, 'gave'), sent(60, 'gave'), ...oks(50, 2)]
    expect(readPlace(place(rows)).s).toBe('holes')
  })

  it('does not, when a re-send has just failed', () => {
    const rows = [...oks(200, 30), sent(9, 'ok', 'task.done', null, 0.1), sent(6, 'gave'), sent(3, 'gave'), sent(2, 'gave')]
    expect(readPlace(place(rows), { halted: true }).s).toBe('broken')
  })
})

describe('boardOf', () => {
  const broken = id => place([...oks(200, 30), sent(9, 'gave'), sent(6, 'gave'), sent(3, 'gave')], { id })
  const fine = id => place(oks(200, 2), { id })

  it('puts the worst first', () => {
    const board = boardOf([fine('a'), place([], { id: 'q' }), broken('b')])
    expect(board.map(b => b.p.id)).toEqual(['b', 'a', 'q'])
    expect(BAD.includes(board[0].r.s)).toBe(true)
  })

  it('keeps the order it was given, so rows do not change places', () => {
    expect(boardOf([fine('a'), broken('b')], { order: ['a', 'b'] }).map(b => b.p.id)).toEqual(['a', 'b'])
  })

  it('leads with the only place in trouble, or the only place', () => {
    expect(leadOf(boardOf([fine('a'), broken('b')]))).toBe('b')
    expect(leadOf(boardOf([fine('a')]))).toBe('a')
    expect(leadOf(boardOf([fine('a'), fine('c')]))).toBe(null)
    expect(leadOf(boardOf([broken('a'), broken('b')]))).toBe(null)
  })
})

describe('gapsOf', () => {
  it('cuts the line from the first miss to the next arrival', () => {
    const p = place([...oks(200, 100), sent(90, 'gave'), sent(88, 'gave'), sent(86, 'gave'), ...oks(80, 2)])
    expect(gapsOf(p, NOW)).toEqual([[NOW - 90 * HOUR, NOW - 80 * HOUR]])
  })

  it('runs an open silence past now, and not one miss alone', () => {
    const open = place([...oks(200, 30), sent(9, 'gave'), sent(6, 'gave'), sent(3, 'gave')])
    expect(gapsOf(open, NOW)).toEqual([[NOW - 9 * HOUR, NOW + DAY]])
    expect(gapsOf(place([...oks(200, 12), sent(2, 'gave')]), NOW)).toEqual([])
  })
})

describe('fromSummary', () => {
  it('turns the server\'s times into numbers', () => {
    const got = fromSummary({ now: '2026-12-24T12:00:00Z', places: [{ id: 'p', name: 'A', kind: 'web', host: 'h', events: ['task.done'], since: null, code: 500, said: null, sent: [{ id: 'd', event: 'task.done', at: '2026-12-24T11:00:00Z', state: 'ok', why: null, tries: 1, delivered_at: '2026-12-24T11:00:01Z' }] }] })
    expect(got.now).toBe(NOW)
    const going = { id: 'g', event: 'task.done', at: '2026-12-24T11:59:59Z', state: 'sending', why: null, tries: 1, delivered_at: null }
    expect(fromSummary({ now: '2026-12-24T12:00:00Z', places: [{ id: 'p', name: 'A', kind: 'web', sent: [going] }] }).places[0].sent).toEqual([])
    expect(got.places[0].sent[0]).toMatchObject({ ev: 'task.done', at: NOW - HOUR, landed: NOW - HOUR + 1000 })
  })
})
