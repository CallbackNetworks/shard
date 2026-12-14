import { useState } from 'react'
import ShareMarquee from './ShareMarquee'
import useBreakpoint from './useBreakpoint'
import { useShareT } from './shareLang'

// One verify door for every shareable node, whichever page the visitor is on
// (ADR-0070, ADR-0071). It resolves the token and dispatches on the node's type, so a
// project unlocks here exactly like an identity does — the scope-to-prefix map this
// replaced silently fell back to the identity path for anything it did not list.
const VERIFY_URL = (token) => `/share/node/${token}/verify`

export default function SharePinGate({ identity, token, onVerified }) {
  const { t } = useShareT()
  const bp = useBreakpoint()
  const isMobile = bp === 'mobile'
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const color = identity?.color || 'var(--kt-hit, #f5f6f7)'

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (pin.length < 4) return
    setLoading(true)
    setError('')
    try {
      const res = await fetch(VERIFY_URL(token), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pin }),
        credentials: 'include',
      })
      if (res.ok) {
        const data = await res.json()
        onVerified(data)
      } else {
        const err = await res.json().catch(() => ({}))
        setError(err.detail || t('share.pin.invalid'))
        setPin('')
      }
    } catch {
      setError(t('share.pin.networkError'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="kt-share-page kt-share-center" style={{ '--share-accent': color }}>
      <ShareMarquee />
      <form onSubmit={handleSubmit} className={isMobile ? 'kt-share-pin is-mobile' : 'kt-share-pin'}>

        {/* Identity avatar */}
        <div className="kt-share-pin-avatar-wrap">
          <div className="kt-share-avatar">
            {identity?.avatar || (identity?.name || '?')[0].toUpperCase()}
          </div>
        </div>

        <div className="kt-share-pin-kicker">
          {t('share.pin.kicker')}
        </div>
        <div className="kt-share-pin-name">
          {identity?.name || t('share.pin.private')}
        </div>

        <div className="kt-share-pin-hint">
          {t('share.pin.hint')}
        </div>

        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          value={pin}
          onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder={t('share.pin.placeholder')}
          aria-label={t('share.pin.placeholder')}
          autoFocus
          className={error ? 'kt-share-pin-input is-error' : 'kt-share-pin-input'}
        />

        {error && (
          <div className="kt-share-pin-error">
            {error}
          </div>
        )}

        <button type="submit" disabled={pin.length < 4 || loading} className="kt-share-pin-submit">
          {loading ? t('share.pin.verifying') : t('share.pin.unlock')}
        </button>
      </form>
    </div>
  )
}
