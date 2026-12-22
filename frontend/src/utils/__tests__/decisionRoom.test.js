import { describe, expect, it } from 'vitest'
import { decisionMatches } from '../decisionRoom'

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
