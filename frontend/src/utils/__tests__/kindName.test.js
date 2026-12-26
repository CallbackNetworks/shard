import { describe, it, expect } from 'vitest'
import { isKnownKind, kindName } from '../kindName'

const t = key => `t:${key}`
const types = new Map([
  ['identity', { key: 'identity', label: 'Identity' }],
  ['area', { key: 'area', label: 'Area' }],
])

describe('what a type is called on a page', () => {
  it('names the kinds the product ships in the reader\'s language, not by the stored label', () => {
    expect(kindName('identity', { t, types })).toBe('t:hierarchy.kind.identity')
    expect(kindName('organization', { t, types })).toBe('t:hierarchy.kind.organization')
    expect(isKnownKind('project')).toBe(true)
  })

  it('leaves a user-defined type the label its owner gave it', () => {
    expect(kindName('area', { t, types })).toBe('Area')
    expect(isKnownKind('area')).toBe(false)
  })

  it('falls back to the key when the registry has not loaded or does not know it', () => {
    expect(kindName('topic', { t, types })).toBe('topic')
    expect(kindName('topic', { t })).toBe('topic')
  })
})
