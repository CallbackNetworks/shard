// Does it arrive (ADR-0186): how each place Shard sends to stands, read off its deliveries.
//
// The newest message of each kind decides. A place has gone silent when the newest
// messages did not arrive, three in a row or half a day of them; one kind is refused when
// that kind alone keeps failing while the rest arrive. A message cut off by a restart is
// not proof of anything, so it never cuts a line on its own.

export const HOUR = 36e5, DAY = 24 * HOUR, DAYS = 14

const missed = x => x.state !== 'ok'

/** The server's summary with its times as numbers. */
export function fromSummary(data) {
  return {
    now: Date.parse(data.now),
    places: data.places.map(p => ({
      id: p.id, name: p.name, kind: p.kind, host: p.host, events: p.events || [], said: p.said, code: p.code,
      first: p.since ? Date.parse(p.since) : null,
      // Tests are in the log and in no reading of how the place stands (ADR-0190).
      tests: p.tests || 0,
      // One on its way has not come to anything yet.
      sent: p.sent.filter(x => x.state !== 'sending').map(x => ({
        id: x.id, ev: x.event, at: Date.parse(x.at), state: x.state, why: x.why, tries: x.tries,
        landed: x.delivered_at ? Date.parse(x.delivered_at) : null,
      })),
    })),
  }
}

/** Several in a row that did not arrive, and not all of them merely uncertain. */
export const silent = run => run.some(x => x.state !== 'cut') && (run.length >= 3 || (run.length > 1 && run.at(-1).at - run[0].at > DAY / 2))

/** The misses around one message, back to the last arrival and on to the next. */
function runOf(sent, m) {
  const i = sent.indexOf(m)
  let a = i, z = i
  while (a && missed(sent[a - 1])) a--
  while (z < sent.length - 1 && missed(sent[z + 1])) z++
  return sent.slice(a, z + 1)
}

/** Something older, sent again, got through after the newest of these was first sent. */
const landedAfter = (sent, at, ev) => sent.some(x => x.state === 'ok' && x.at <= at && x.landed > at && (!ev || x.ev === ev))

/**
 * How one place stands. `halted` says a re-send to it has just failed, which outweighs
 * whatever got through before that.
 */
export function readPlace(p, { halted = false } = {}) {
  if (p.kind === 'off') return { s: 'off' }
  const { sent } = p, m = sent.filter(missed), last = sent.at(-1)
  if (!last) return { s: 'quiet' }
  let lastOk = -1
  sent.forEach((x, i) => { if (x.state === 'ok') lastOk = i })
  const kinds = [...new Set(m.map(x => x.ev))]
  // A kind that was being refused is back when one of it, sent again, arrived after its
  // newest miss. Fewer than three misses were never a refusal, so nothing came back.
  const newest = ev => m.findLast(x => x.ev === ev)
  const refusedOnce = ev => m.filter(x => x.ev === ev && x.state !== 'cut').length > 2
  const backEv = new Set(halted ? [] : kinds.filter(ev => refusedOnce(ev) && landedAfter(sent, newest(ev).at, ev)))
  const end = sent.slice(lastOk + 1)
  // What came through a moment ago outweighs what failed before it: the place is back,
  // whatever is still to be sent.
  if (!halted && silent(end) && landedAfter(sent, end.at(-1).at)) return { s: 'back', m, since: m[0].at, why: m.at(-1).why }
  const tail = end.filter(x => !backEv.has(x.ev))
  // The rest arriving says nothing about a kind that is refused every time, so each kind
  // answers for its own newest message.
  const stuck = kinds.map(ev => {
    const of = sent.filter(x => x.ev === ev)
    let k = of.length
    while (k && missed(of[k - 1])) k--
    const t = of.slice(k).filter(x => x.state !== 'cut')
    return { ev, t, end: t.at(-1) }
  }).filter(k => k.end && !backEv.has(k.ev) && (k.end.why === 'body' || runOf(sent, k.end).every(x => x.ev === k.ev)))
  const part = stuck.filter(k => k.t.length > 2 && sent.some(x => x.ev !== k.ev && x.state === 'ok' && x.at > k.t[0].at))
  const refused = x => part.some(k => k.ev === x.ev)
  const rest = tail.filter(x => !refused(x))
  // The whole place going silent outweighs one kind being refused before that.
  if (silent(rest)) return { s: 'broken', m, since: p.first || rest[0].at, why: rest.at(-1).why }
  if (part.length) return { s: 'part', m, since: part[0].t[0].at, why: part[0].end.why, ev: part.map(k => k.ev) }
  if (tail.length && tail.at(-1).state !== 'cut') return { s: 'last1', m, since: tail[0].at, why: tail.at(-1).why, again: tail.at(-1).state === 'again' }
  if (stuck.length) {
    const k = stuck.at(-1)
    return { s: 'last1', m, since: k.t[0].at, why: k.end.why, again: k.end.state === 'again', ev: [k.ev] }
  }
  const ev = [...new Set(m.filter(x => backEv.has(x.ev)).map(x => x.ev))]
  if (ev.length) return { s: 'backEv', m, since: m[0].at, why: m.at(-1).why, ev }
  if (m.length) return { s: m.every(x => x.state === 'cut') ? 'unsure' : 'holes', m, since: m[0].at, once: m.at(-1).at - m[0].at < DAY, why: m.at(-1).why, last: last.at }
  return { s: 'fine', m, last: sent[lastOk].at }
}

const RANK = { broken: 0, part: 1, last1: 1.5, back: 2, backEv: 2, holes: 2, unsure: 2, fine: 3, quiet: 4, off: 5 }
export const BAD = ['broken', 'part', 'last1'], HOLES = ['holes', 'unsure', 'back', 'backEv']

/**
 * Every place with how it stands, worst first. `order` is the order they were first drawn
 * in: sending something again must not make rows change places under the reader's hand.
 */
export function boardOf(places, { order = null, halted = new Set() } = {}) {
  const all = places.map(p => ({ p, r: readPlace(p, { halted: halted.has(p.id) }) }))
  const rank = (a, b) => RANK[a.r.s] - RANK[b.r.s]
    || (a.r.s === 'broken' && b.r.s === 'broken' ? a.r.since - b.r.since : a.r.s === 'fine' ? b.p.sent.length - a.p.sent.length : 0)
  if (!order) return all.sort(rank)
  const at = id => (order.includes(id) ? order.indexOf(id) : Infinity)
  return all.sort((a, b) => at(a.p.id) - at(b.p.id) || rank(a, b))
}

/** The place the words are about before any is picked: the only one in trouble, or the only one. */
export function leadOf(board) {
  const bad = board.filter(b => BAD.includes(b.r.s)), live = board.filter(b => b.p.sent.length)
  return (bad.length === 1 ? bad[0] : live.length === 1 ? live[0] : null)?.p.id || null
}

/** The stretches in which nothing got through, as [from, to] in time. */
export function gapsOf(p, now, { back = false } = {}) {
  const gaps = []
  let run = []
  p.sent.forEach(x => {
    if (missed(x)) { run.push(x); return }
    if (silent(run)) gaps.push([run[0].at, x.at])
    run = []
  })
  if (silent(run)) gaps.push([p.first ? now - DAYS * DAY - HOUR : run[0].at, back ? now - 7 * HOUR : now + DAY])
  return gaps
}
