import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import en from './en.json'
import zhTW from './zh-TW.json'

i18n
  .use(initReactI18next)
  .init({
    resources: {
      en: { translation: en },
      'zh-TW': { translation: zhTW },
    },
    lng: localStorage.getItem('lang') || 'en',
    fallbackLng: 'en',
    interpolation: { escapeValue: false },
  })

// The page says which language it is in: a screen reader picks its voice by it, and the
// stylesheet breaks and spaces Chinese by it.
const say = lng => { if (typeof document !== 'undefined') document.documentElement.lang = lng }
say(i18n.language)

i18n.on('languageChanged', (lng) => {
  localStorage.setItem('lang', lng)
  say(lng)
})

export default i18n
