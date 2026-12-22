import { createContext, useContext, useMemo, useState } from 'react'
import { I18nextProvider } from 'react-i18next'
import i18n from '../../i18n'

/**
 * The share page's language. A visitor holding a share link has no session and no
 * settings, so their language is read from what they brought with them: a choice they
 * made on a share page before, else the language this browser already uses for the
 * app, else the browser's own languages. Their choice is kept under its own key, so a
 * visitor switching a share to English never changes the owner's app language on the
 * same machine — `i18n.changeLanguage` would, since it persists globally.
 */
export const SHARE_LANGS = ['en', 'zh-TW']
const KEY = 'share.lang'

function read(key) {
  try { return localStorage.getItem(key) } catch { return null }
}

export function initialShareLang() {
  const chosen = read(KEY)
  if (SHARE_LANGS.includes(chosen)) return chosen
  const app = read('lang')
  if (SHARE_LANGS.includes(app)) return app
  const langs = (typeof navigator !== 'undefined' && (navigator.languages || [navigator.language])) || []
  return langs.some(l => /^zh\b/i.test(l || '')) ? 'zh-TW' : 'en'
}

const fallback = () => {
  const lang = SHARE_LANGS.includes(i18n.language) ? i18n.language : 'en'
  return { lang, t: i18n.getFixedT(lang), setLang: () => {} }
}

const ShareLangContext = createContext(null)

export function ShareLangProvider({ children }) {
  const [lang, setLangState] = useState(initialShareLang)
  const value = useMemo(() => ({
    lang,
    t: i18n.getFixedT(lang),
    setLang: next => {
      try { localStorage.setItem(KEY, next) } catch { /* private mode: the choice lasts this visit */ }
      setLangState(next)
    },
  }), [lang])
  // The components borrowed from the owner's pages call `useTranslation`; a clone in the
  // visitor's language answers them without touching the app's own.
  const local = useMemo(() => i18n.cloneInstance({ lng: lang, initAsync: false }), [lang])
  return (
    <ShareLangContext.Provider value={value}>
      <I18nextProvider i18n={local}>{children}</I18nextProvider>
    </ShareLangContext.Provider>
  )
}

// `t` bound to the share page's language, plus the language itself (for dates and
// numbers) and a way to change it. Outside a provider — a component rendered on its
// own in a test — it follows the app's current language.
export function useShareT() {
  return useContext(ShareLangContext) || fallback()
}

// The switch between the two, for the top of the page.
export function ShareLangSwitch() {
  const { lang, setLang } = useShareT()
  return (
    <span className="kt-share-lang" role="group" aria-label="Language / 語言">
      {[['en', 'EN'], ['zh-TW', '中文']].map(([key, label]) => (
        <button key={key} type="button" aria-pressed={lang === key} onClick={() => setLang(key)}>{label}</button>
      ))}
    </span>
  )
}
