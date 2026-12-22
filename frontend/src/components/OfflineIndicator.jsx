import { WifiOff, RefreshCw } from 'lucide-react'
import { DARK } from '../constants/theme'
import useOfflineSync from '../hooks/useOfflineSync'
import { useTranslation } from 'react-i18next'

export default function OfflineIndicator() {
  const { t } = useTranslation()
  const { isOnline, pendingCount, syncing, syncPending } = useOfflineSync()

  if (isOnline && pendingCount === 0) return null

  return (
    <div className="kt-offline-indicator" style={{
      position: 'fixed', bottom: 16, left: '50%', transform: 'translateX(-50%)', zIndex: 310,
      display: 'flex', alignItems: 'center', gap: 8,
      padding: '8px 16px', borderRadius: 0,
      background: isOnline ? DARK.elevated : 'color-mix(in srgb, var(--kt-hit) 15%, transparent)',
      border: `1px solid ${isOnline ? 'rgba(var(--kt-ink-rgb), 0.1)' : 'color-mix(in srgb, var(--kt-hit) 32%, transparent)'}`,
      color: isOnline ? DARK.text : DARK.success,
      fontSize: 13.5, fontWeight: 500,
      boxShadow: '6px 6px 0 rgba(0,0,0,0.35)',
    }}>
      {!isOnline && (
        <>
          <WifiOff size={14} />
          <span>{t('offline.offline')}</span>
        </>
      )}
      {pendingCount > 0 && (
        <span style={{ color: DARK.warning }}>
          {t('offline.pending', { count: pendingCount })}
        </span>
      )}
      {isOnline && pendingCount > 0 && (
        <button
          onClick={syncPending}
          disabled={syncing}
          style={{
            background: 'none', border: 'none', cursor: 'pointer',
            color: DARK.info, display: 'flex', alignItems: 'center', gap: 3,
            fontSize: 13, padding: 0,
          }}
        >
          <RefreshCw size={12} style={{ animation: syncing ? 'spin 1s linear infinite' : 'none' }} />
          {syncing ? 'Syncing...' : 'Sync now'}
        </button>
      )}
    </div>
  )
}
