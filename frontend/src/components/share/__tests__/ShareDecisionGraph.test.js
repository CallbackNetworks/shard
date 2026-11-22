import { describe, expect, it } from 'vitest'
import { focusSubset, layoutLanes } from '../ShareDecisionGraph'

const ref = id => ({ id, title: id })
const d = (id, project_id, rels = {}) => ({ id, name: id, project_id, decision_status: 'proposed', ...rels })

describe('focusSubset', () => {
  const all = [
    d('a1', 'A', { requires: [ref('b1')], governs: [ref('t1')] }),
    d('a2', 'A'),
    d('b1', 'B', { required_by: [ref('a1')], conflicts_with: [ref('b2')], governs: [ref('t2')] }),
    d('b2', 'B', { conflicts_with: [ref('b1')] }),
    d('c1', 'C'),
  ]

  it('draws everything when nothing is focused', () => {
    expect(focusSubset(all, null).shown).toHaveLength(5)
  })

  it('keeps the focus, fades its direct neighbours and counts what it leaves out', () => {
    const { shown, outside, omitted } = focusSubset(all, 'A')
    expect(shown.map(x => x.id).sort()).toEqual(['a1', 'a2', 'b1'])
    expect([...outside]).toEqual(['b1'])
    // b2 is linked, but only to b1 — a neighbour's own relations are not the focus.
    expect(omitted).toBe(1)
  })

  it('strips a neighbour of every relation that does not touch the focus', () => {
    const b1 = focusSubset(all, 'A').shown.find(x => x.id === 'b1')
    expect(b1.conflicts_with).toEqual([])
    expect(b1.governs).toEqual([])
    expect(b1.required_by.map(r => r.id)).toEqual(['a1'])
  })
})

describe('layoutLanes', () => {
  const at = day => `2026-11-${String(day).padStart(2, '0')}T10:00:00`
  const rec = (id, day, rels = {}, status = 'accepted') => ({ id, name: id, created_at: at(day), decision_status: status, ...rels })

  // Two unrelated chains: old1 -> new1 (newer), old2 -> new2 (older).
  const decisions = [
    rec('old1', 10, { superseded_by: [ref('new1')] }, 'superseded'),
    rec('new1', 20, { supersedes: [ref('old1')], governs: [ref('t1')] }),
    rec('old2', 1, { superseded_by: [ref('new2')] }, 'superseded'),
    rec('new2', 5, { supersedes: [ref('old2')] }),
    rec('alone', 25),
  ]
  const g = layoutLanes(decisions, 900)
  const node = id => g.nodes.find(n => n.id === id)

  it('gives each unrelated chain its own lane, the most recent first', () => {
    expect(g.lanes).toBe(2)
    expect(node('new1').y).toBeLessThan(node('new2').y)
    expect(node('old1').y).toBe(node('new1').y)
  })

  it('draws a chain left to right, from where it started to where it stands', () => {
    expect(node('old1').x).toBeLessThan(node('new1').x)
    const link = g.links.find(l => l.rel === 'supersedes' && l.to === 'new1')
    expect(link.from).toBe('old1')
  })

  it('marks the record a chain stands on now', () => {
    expect(node('new1').current).toBe(true)
    expect(node('old1').current).toBe(false)
  })

  it('hangs the work a decision governs in its lane and leaves unlinked records out, counted', () => {
    expect(node('work:t1').y).toBeGreaterThan(node('new1').y)
    expect(node('alone')).toBeUndefined()
    expect(g.unlinked).toBe(1)
  })
})
