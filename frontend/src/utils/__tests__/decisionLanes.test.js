import { describe, it, expect } from 'vitest'
import { chainOf, decisionGist, decisionLanes, orderDecisions } from '../decisionLanes'

const d = (id, day, supersedes = [], superseded_by = []) => ({
  id, created_at: `2026-01-${String(day).padStart(2, '0')}T00:00:00Z`,
  supersedes: supersedes.map(x => ({ id: x })), superseded_by: superseded_by.map(x => ({ id: x })),
})

describe('decisionLanes', () => {
  it('keeps what holds on the trunk and hangs what it replaced beside it', () => {
    const { lane, edges } = decisionLanes([d('new', 9, ['old']), d('other', 8), d('old', 7)])
    expect(lane).toEqual([0, 0, 1])
    expect(edges).toEqual([{ from: 0, to: 2, lane: 1, hue: 0 }])
  })

  it('runs a chain down one lane instead of stepping out at every link', () => {
    const { lane, hue } = decisionLanes([d('c', 9, ['b']), d('b', 8, ['a']), d('a', 7)])
    expect(lane).toEqual([0, 1, 1])
    expect(new Set(hue).size).toBe(1)
  })

  it('gives chains that overlap their own lanes, and reuses a lane once it is free', () => {
    const { lane } = decisionLanes([
      d('a2', 9, ['a1']), d('b2', 8, ['b1']), d('a1', 7), d('b1', 6), d('c2', 5, ['c1']), d('c1', 4),
    ])
    expect(lane).toEqual([0, 0, 1, 2, 0, 1])
  })

  it('separates several decisions replaced by one', () => {
    const { lane, edges } = decisionLanes([d('n', 9, ['x', 'y']), d('x', 8), d('y', 7)])
    expect(lane[1]).not.toBe(lane[2])
    expect(edges).toHaveLength(2)
  })

  it('draws a decision replaced twice once, with a line from each', () => {
    const { edges, lane } = decisionLanes([d('p', 9, ['x']), d('q', 8, ['x']), d('x', 7)])
    expect(edges.map(e => e.to)).toEqual([2, 2])
    expect(lane).toEqual([0, 0, 1])
  })

  it('ignores a relation whose far end is not on screen', () => {
    expect(decisionLanes([d('n', 9, ['gone'])]).edges).toEqual([])
  })
})

describe('orderDecisions', () => {
  it('is newest first', () => {
    expect(orderDecisions([d('a', 1), d('b', 3), d('c', 2)]).map(x => x.id)).toEqual(['b', 'c', 'a'])
  })

  it('stands a replacement above what it replaced even when it was written first', () => {
    expect(orderDecisions([d('new', 1, ['old']), d('old', 5)]).map(x => x.id)).toEqual(['new', 'old'])
  })

  it('survives a cycle', () => {
    expect(orderDecisions([d('a', 1, ['b']), d('b', 2, ['a'])])).toHaveLength(2)
  })
})

it('chainOf joins both directions and leaves the rest alone', () => {
  const chain = chainOf([d('c', 3, ['b']), d('b', 2, ['a'], ['c']), d('a', 1, [], ['b']), d('z', 1)])
  expect(chain.get('a')).toBe(chain.get('c'))
  expect(chain.get('z')).not.toBe(chain.get('c'))
})

describe('decisionGist', () => {
  it('reads the first two sections whatever they are called', () => {
    expect(decisionGist('## 背景\n太慢\n\n## 決策\n- 加快取\n')).toEqual({ why: '太慢', what: '加快取' })
  })
  it('takes unstructured text as the reason', () => {
    expect(decisionGist('Because it broke')).toEqual({ why: 'Because it broke', what: '' })
    expect(decisionGist(null)).toEqual({ why: '', what: '' })
  })
})
