import { describe, expect, it } from 'vitest'

import { whole } from '../utils'

describe('a line that breaks between two counts', () => {
  it('keeps a count with what was counted', () => {
    expect(whole('Beta: 3 of 6 tasks done, 7 days left.')).toBe('Beta: 3\u00a0of 6\u00a0tasks\u00a0done, 7\u00a0days\u00a0left.')
    expect(whole('還有 5 天，落後 9 項。')).toBe('還有\u00a05\u00a0天，落後\u00a09\u00a0項。')
  })
})
