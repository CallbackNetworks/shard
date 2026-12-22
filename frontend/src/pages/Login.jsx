import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import GateScene from '../components/GateScene'

export default function Login() {
  const { t } = useTranslation()
  const { login } = useAuth()
  const [password, setPassword] = useState('')
  const [error, setError] = useState(false)
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError(false)
    setLoading(true)
    try {
      await login(password)
      // Only a path of this app: `next` comes from the address bar, so anything else
      // (another site, a `javascript:` address) could have been put there by a link.
      const next = new URLSearchParams(window.location.search).get('next') || '/'
      window.location.href = /^\/(?![/\\])/.test(next) ? next : '/'
    } catch {
      setError(true)
      setPassword('')
    } finally {
      setLoading(false)
    }
  }

  return (
    <GateScene title={t('login.title')}>
      <form onSubmit={handleSubmit}>
        <input
          type="password"
          value={password}
          onChange={e => { setPassword(e.target.value); setError(false) }}
          placeholder={t('login.password')}
          aria-label={t('login.password')}
          aria-invalid={error}
          autoComplete="current-password"
          autoFocus
        />
        <button type="submit" disabled={!password || loading}>
          {loading ? t('login.verifying') : t('login.enter')}
        </button>
      </form>
      {error && <div role="alert">{t('login.incorrectPassword')}</div>}
    </GateScene>
  )
}
