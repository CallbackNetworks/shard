import { describe, expect, it } from 'vitest'
import { buildDecisionLineages, decisionMatches } from '../decisionRoom'

describe('buildDecisionLineages', () => {
  const ref = (d) => ({ id: d.id, type: 'decision', title: d.name })

  const v3 = { id: 'v3', name: 'Third', decision_status: 'accepted' }
  const v2 = { id: 'v2', name: 'Second', decision_status: 'superseded' }
  const v1 = { id: 'v1', name: 'First', decision_status: 'superseded' }
  const lone = { id: 'lone', name: 'Alone', decision_status: 'accepted' }
  const chain = [
    { ...v3, supersedes: [ref(v2)] },
    { ...v2, supersedes: [ref(v1)], superseded_by: [ref(v3)] },
    { ...v1, superseded_by: [ref(v2)] },
    lone,
  ]

  it('heads a lineage with the current decision and walks back through what it replaced', () => {
    const lineages = buildDecisionLineages(chain)
    expect(lineages.map(l => l.id)).toEqual(['v3', 'lone'])
    expect(lineages[0].chain.map(r => [r.decision.id, r.depth])).toEqual([
      ['v3', 0], ['v2', 1], ['v1', 2],
    ])
  })

  it('gives a decision with no relations a lineage of one', () => {
    const lineages = buildDecisionLineages(chain)
    expect(lineages[1].chain).toEqual([{ decision: lone, depth: 0, parentId: null }])
  })

  it('names the decision each row was replaced by, so the rail can withdraw the edge', () => {
    // The rail *is* the supersession edge; without the parent it would be a picture of
    // a relation with no way to act on it, and the withdraw control had to stay on a
    // chip the rail already made redundant.
    const [head] = buildDecisionLineages(chain)
    expect(head.chain.map(r => [r.decision.id, r.parentId])).toEqual([
      ['v3', null], ['v2', 'v3'], ['v1', 'v2'],
    ])
    expect([...head.chainIds]).toEqual(['v3', 'v2', 'v1'])
  })

  it('promotes a child to a head when its replacement is filtered out', () => {
    // Same rule as the structure map and the board (ADR-0069, ADR-0094): resolution
    // happens within the visible set, so filtering never makes a record disappear.
    const lineages = buildDecisionLineages(chain.filter(d => d.id !== 'v3'))
    expect(lineages.map(l => l.id)).toEqual(['v2', 'lone'])
    expect(lineages[0].chain.map(r => r.decision.id)).toEqual(['v2', 'v1'])
  })

  it('still shows a record caught in a supersession cycle', () => {
    const a = { id: 'a', name: 'A' }
    const b = { id: 'b', name: 'B' }
    const cyclic = [
      { ...a, supersedes: [ref(b)], superseded_by: [ref(b)] },
      { ...b, supersedes: [ref(a)], superseded_by: [ref(a)] },
    ]
    const ids = buildDecisionLineages(cyclic).flatMap(l => l.chain.map(r => r.decision.id))
    expect(ids.sort()).toEqual(['a', 'b'])
  })

})

describe('decisionMatches', () => {
  const decision = { name: 'ADR-0118: a decision is a node type', description: 'supersedes and governs' }

  it('matches an empty query', () => {
    expect(decisionMatches(decision, '   ')).toBe(true)
  })

  it('reaches the ADR number in the title', () => {
    expect(decisionMatches(decision, '0118')).toBe(true)
  })

  it('reaches the body and the project name', () => {
    expect(decisionMatches(decision, 'governs')).toBe(true)
    expect(decisionMatches(decision, 'shard', 'Shard')).toBe(true)
    expect(decisionMatches(decision, 'nothing here')).toBe(false)
  })
})
