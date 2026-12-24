/**
 * Whose a project is has one answer (ADR-0094). It can be both contained by something and
 * owned by someone, two different relations (ADR-0078): containment names it, and ownership
 * steps in only when nothing contains it.
 */
import { describe, expect, it } from 'vitest'
import { ownerOf } from '../projectGroups'

const ref = (id, title, type = 'identity') => ({ id, title, type })

describe('ownerOf', () => {
  it('is the nearest container', () => {
    expect(ownerOf({ trails: [[ref('o1', 'CGCG', 'organization'), ref('i1', 'Pipeline dev')]], owners: [] }).title).toBe('Pipeline dev')
  })
  it('falls back to the owning identity', () => {
    expect(ownerOf({ trails: [], owners: [ref('i9', 'Solo creator')] }).title).toBe('Solo creator')
  })
  it('takes the first trail when there are two', () => {
    expect(ownerOf({ trails: [[ref('i1', 'First')], [ref('i2', 'Second')]], owners: [] }).title).toBe('First')
  })
  // A goal contains the projects it keeps score from; that does not make them its own.
  it('is never a goal', () => {
    expect(ownerOf({ trails: [[ref('g1', 'Ship by June', 'goal')], [ref('i1', 'Ann')]], owners: [] }).title).toBe('Ann')
    expect(ownerOf({ trails: [[ref('g1', 'Ship by June', 'goal')]], owners: [ref('i2', 'Bo')] }).title).toBe('Bo')
  })
  it('is nobody when nothing says', () => { expect(ownerOf(undefined)).toBeNull() })
})
