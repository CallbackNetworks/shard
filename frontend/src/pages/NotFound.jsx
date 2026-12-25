import { Link } from 'react-router'
import { useTranslation } from 'react-i18next'

/** An address that is not a page. Says so, and offers the way back. */
export default function NotFound() {
  const { t } = useTranslation()
  return (
    <div style={{ padding: '72px 24px', maxWidth: 560 }}>
      <h1 style={{ margin: 0, font: '500 28px/1.2 var(--kt-display, var(--kt-body))', color: 'var(--kt-ink)' }}>{t('notFound.title')}</h1>
      <p style={{ margin: '12px 0 20px', color: 'var(--kt-soft)' }}>{t('notFound.body')}</p>
      <Link to="/" style={{ color: 'var(--kt-ink)', textDecoration: 'underline', textUnderlineOffset: 3 }}>{t('notFound.back')}</Link>
    </div>
  )
}
