import { useShareT } from './shareLang'

export default function ShareFooter({ generatedAt }) {
  const { t, lang } = useShareT()
  return (
    <footer className="kt-share-footer">
      <span>{t('share.footer.live')}</span>
      {generatedAt && <span>{t('share.footer.lastUpdated', { time: new Date(generatedAt).toLocaleString(lang) })}</span>}
    </footer>
  )
}
