import { act, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { initialShareLang, ShareLangProvider, ShareLangSwitch, useShareT } from '../shareLang'

function Probe() {
  const { t, lang } = useShareT()
  return <p data-lang={lang}>{t('share.close')}</p>
}

afterEach(() => {
  localStorage.clear()
  vi.restoreAllMocks()
})

describe('initialShareLang', () => {
  it('follows a choice made on a share page before anything else', () => {
    localStorage.setItem('share.lang', 'zh-TW')
    localStorage.setItem('lang', 'en')
    expect(initialShareLang()).toBe('zh-TW')
  })

  it('falls back to the language this browser uses for the app', () => {
    localStorage.setItem('lang', 'zh-TW')
    expect(initialShareLang()).toBe('zh-TW')
  })

  it('reads a visitor with no history from their browser languages', () => {
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-HK', 'en'])
    expect(initialShareLang()).toBe('zh-TW')
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-FR', 'de'])
    expect(initialShareLang()).toBe('en')
  })
})

describe('the share page language switch', () => {
  it('translates the page and keeps the choice apart from the app language', () => {
    localStorage.setItem('share.lang', 'en')
    localStorage.setItem('lang', 'en')
    render(<ShareLangProvider><ShareLangSwitch /><Probe /></ShareLangProvider>)
    expect(screen.getByText('Close')).toBeTruthy()
    act(() => screen.getByRole('button', { name: '中文' }).click())
    expect(screen.getByText('關閉')).toBeTruthy()
    expect(localStorage.getItem('share.lang')).toBe('zh-TW')
    // A visitor switching a share's language must not change the owner's app.
    expect(localStorage.getItem('lang')).toBe('en')
  })
})
