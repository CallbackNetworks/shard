import { useState } from 'react'
import GateScene from '../GateScene'
import { readerZone } from '../../utils/readerDay'
import { ShareLangSwitch, useShareT } from './shareLang'

// One verify door for every shareable node, whichever page the visitor is on
// (ADR-0070, ADR-0071). It resolves the token and dispatches on the node's type, so a
// project unlocks here exactly like an identity does — the scope-to-prefix map this
// replaced silently fell back to the identity path for anything it did not list.
const VERIFY_URL = (token) => `/share/node/${token}/verify?${new URLSearchParams({ tz: readerZone() })}`

export default function SharePinGate({ identity, token, onVerified }) {
  const { t, lang } = useShareT()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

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
    <GateScene lang={lang} title={identity?.name || t('share.pin.private')} hint={t('share.pin.hint')} corner={<ShareLangSwitch />}>
      <form onSubmit={handleSubmit}>
        <input
          type="password"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          value={pin}
          onChange={e => setPin(e.target.value.replace(/\D/g, ''))}
          placeholder={t('share.pin.placeholder')}
          aria-label={t('share.pin.placeholder')}
          aria-invalid={!!error}
          autoFocus
        />
        <button type="submit" disabled={pin.length < 4 || loading}>
          {loading ? t('share.pin.verifying') : t('share.pin.unlock')}
        </button>
      </form>
      {error && <div role="alert">{error}</div>}
    </GateScene>
  )
}
