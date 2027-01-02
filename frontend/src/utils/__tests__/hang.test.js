import { describe, expect, it } from 'vitest'
import { hang } from '../hang'

describe('hang', () => {
  it('moves out only a sentence that begins with a Chinese opening mark', () => {
    expect(hang('「移除舊端點」卡住後面 3 件')).toEqual({ textIndent: '-0.5em' })
    for (const text of ['把「為什麼」寫下來', 'Cut over DNS holds up 3', '', undefined]) expect(hang(text)).toBeUndefined()
  })
})
