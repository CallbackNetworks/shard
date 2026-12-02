import { describe, expect, it } from 'vitest'
import { layoutLanes } from '../ShareDecisionGraph'

const ref = id => ({ id, title: id })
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
    const work = g.nodes.find(n => n.kind === 'work' && n.name === 't1')
    expect(work.y).toBeGreaterThan(node('new1').y + node('new1').h)
    expect(node('alone')).toBeUndefined()
    expect(g.unlinked).toBe(1)
  })

  it('draws shared work under each lane that governs it, so no line crosses another lane', () => {
    const shared = layoutLanes([
      rec('a0', 1, { superseded_by: [ref('a1')] }, 'superseded'),
      rec('a1', 2, { supersedes: [ref('a0')], governs: [ref('repo')] }),
      rec('b0', 3, { superseded_by: [ref('b1')] }, 'superseded'),
      rec('b1', 4, { supersedes: [ref('b0')], governs: [ref('repo')] }),
    ], 900)
    const repos = shared.nodes.filter(n => n.kind === 'work')
    expect(repos).toHaveLength(2)
    for (const l of shared.links.filter(l => l.rel === 'governs')) {
      // Each line ends just below its own decision, never in the other lane.
      expect(l.target.y - l.source.y).toBeLessThan(120)
    }
  })
})
