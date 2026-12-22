import { describe, expect, it } from 'vitest'

import { personOf, plainDetail } from '../utils'

describe('what a visitor reads of the log', () => {
  it('drops the door a change came through', () => {
    expect(plainDetail('Task "A" changed from todo to done via API')).toBe('Task "A" changed from todo to done')
    expect(plainDetail('Task "B" created by workflow rule')).toBe('Task "B" created')
    expect(plainDetail('Comment added via API by api:Codex Agent')).toBe('Comment added')
    expect(plainDetail('Task "Reviewed by api: v2" created')).toBe('Task "Reviewed by api: v2" created')
    expect(plainDetail('Task "C" renamed')).toBe('Task "C" renamed')
  })
  it('names a person, never a key or an agent', () => {
    expect(personOf('Ada')).toBe('Ada')
    expect(personOf('api:nt909:codex/gpt')).toBeNull()
    expect(personOf('visitor:abc')).toBeNull()
    expect(personOf(null)).toBeNull()
  })
})
