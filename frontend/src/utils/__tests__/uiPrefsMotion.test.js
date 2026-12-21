import { describe, it, expect, afterEach } from 'vitest'
import { applyUiPrefs } from '../uiPrefs'

/**
 * ADR-0174: the in-app "reduce motion" switch adds to the system setting, it does
 * not replace it. With the switch off (the default) the attribute is absent, so the
 * stylesheet's `@media (prefers-reduced-motion: reduce) :root:not([data-motion=
 * "full"])` rules can match. Writing "full" for "off" made them unreachable for
 * every user who had not found the switch.
 */
describe('applyUiPrefs and motion', () => {
  afterEach(() => document.documentElement.removeAttribute('data-motion'))

  it('leaves the decision to the system when the user has not asked', () => {
    document.documentElement.setAttribute('data-motion', 'full')
    applyUiPrefs({ reduceMotion: false })
    expect(document.documentElement.hasAttribute('data-motion')).toBe(false)
  })

  it('reduces motion when the user asked for it', () => {
    applyUiPrefs({ reduceMotion: true })
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced')
  })
})
