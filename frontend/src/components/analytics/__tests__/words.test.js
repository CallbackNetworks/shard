import { describe, expect, it } from 'vitest'

import { kept } from '../words'

// What may end up on a line of its own: `~` is a space that does not break, `+` a joint.
const shown = said => kept(said).replaceAll('\u00a0', '~').replaceAll('\u2060', '+')

describe('a sentence that never breaks inside a number', () => {
  it('holds a count to what was counted and to the word before it', () => {
    expect(shown('Since Dec 3: 21 came in, 16 finished, 7 failed.')).toBe('Since Dec~3: 21~came in, 16~finished, 7~failed.')
    expect(shown('about 1 in 46 is finished in the 5 months after')).toBe('about~1~in~46~is finished in the~5~months after')
    expect(shown('The 12 shorter ones take 15% longer. 37h 45m said.')).toBe('The~12~shorter ones take~15%~longer. 37h~45m~said.')
  })

  it('holds a unit of two or three characters together in Chinese', () => {
    expect(shown('之後 5 個月內大約每 46 件才做完 1 件。')).toBe('之後~5~個+月內大約每~46~件才做完~1~件。')
    expect(shown('估 37 小時 45 分')).toBe('估~37~小+時~45~分')
    expect(shown('估 3 小時以上的任務')).toBe('估~3~小+時+以+上的任務')
  })

  it('leaves a sentence without a number alone', () => {
    expect(shown('After a month, things rarely get done')).toBe('After a month, things rarely get done')
  })
})
