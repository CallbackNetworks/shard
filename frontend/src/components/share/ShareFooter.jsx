import { useShareT } from './shareLang'

export default function ShareFooter({ generatedAt }) {
  const { t, lang } = useShareT()
  const ts = generatedAt ? new Date(generatedAt).toLocaleString(lang) : ''

  return (
    <div className="kt-share-footer">
      {/* Auto-refresh indicator */}
      <div className="kt-share-live">
        <span />
        <span>
          {t('share.footer.live')}
        </span>
      </div>

      {ts && (
        <span className="kt-share-footer-time">
          {t('share.footer.lastUpdated', { time: ts })}
        </span>
      )}
    </div>
  )
}
