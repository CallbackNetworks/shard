import { useState, useRef, useEffect } from 'react'
import { qk } from '../api/queryKeys'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useNavigate } from 'react-router'
import { useTranslation } from 'react-i18next'
import { Bell, Check, CheckCheck, X, AlertCircle, Clock, CheckCircle2, XCircle } from 'lucide-react'
import {
  getNotifications, getUnreadCount,
  markNotificationRead, markAllNotificationsRead, dismissNotification,
} from '../api/client'
import { BRAND, DARK, STATUS_COLOR } from '../constants/theme'
import { useUiPrefs, refreshInterval } from '../utils/uiPrefs'

const TYPE_ICON = {
  'task.done': <CheckCircle2 size={13} style={{ color: STATUS_COLOR.done }} />,
  'task.failed': <XCircle size={13} style={{ color: STATUS_COLOR.failed }} />,
  'task.due_soon': <Clock size={13} style={{ color: '#f59e0b' }} />,
  'task.overdue': <AlertCircle size={13} style={{ color: STATUS_COLOR.failed }} />,
  'project.complete': <CheckCheck size={13} style={{ color: STATUS_COLOR.done }} />,
}

function timeAgo(dateStr, t) {
  if (!dateStr) return ''
  const diff = (Date.now() - new Date(dateStr).getTime()) / 1000
  if (diff < 60) return t('notifications.justNow')
  if (diff < 3600) return t('notifications.minutesAgo', { n: Math.floor(diff / 60) })
  if (diff < 86400) return t('notifications.hoursAgo', { n: Math.floor(diff / 3600) })
  return t('notifications.daysAgo', { n: Math.floor(diff / 86400) })
}

export default function NotificationCenter() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const panelRef = useRef(null)
  const prefs = useUiPrefs()

  const { data: countData } = useQuery({
    queryKey: qk.notificationCount(),
    queryFn: getUnreadCount,
    refetchInterval: refreshInterval(60000, prefs),
  })

  const { data: notifications = [] } = useQuery({
    queryKey: qk.notifications(),
    queryFn: () => getNotifications({ limit: 30 }),
    enabled: open,
  })

  const unread = countData?.count || 0

  const markRead = useMutation({
    mutationFn: markNotificationRead,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.notifications() })
      qc.invalidateQueries({ queryKey: qk.notificationCount() })
    },
  })

  const markAll = useMutation({
    mutationFn: markAllNotificationsRead,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.notifications() })
      qc.invalidateQueries({ queryKey: qk.notificationCount() })
    },
  })

  const dismiss = useMutation({
    mutationFn: dismissNotification,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: qk.notifications() })
      qc.invalidateQueries({ queryKey: qk.notificationCount() })
    },
  })

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  const handleClickNotif = (notif) => {
    if (!notif.read) markRead.mutate(notif.id)
    if (notif.link) {
      navigate(notif.link)
      setOpen(false)
    }
  }

  return (
    <div ref={panelRef} className="kt-notification-center" style={{
      position: 'fixed', top: 12, right: 12, zIndex: 300,
    }}>
      {/* Bell button */}
      <button
        onClick={() => setOpen(v => !v)}
        style={{
          position: 'relative',
          background: open ? 'var(--kt-elev-2)' : DARK.elevated,
          border: `1px solid ${DARK.border}`,
          borderRadius: 0,
          width: 34, height: 34,
          cursor: 'pointer',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          color: DARK.textMid,
          transition: 'background 0.15s',
        }}
        title={t('notifications.bell')}
        // The badge text used to become the whole accessible name ("9+").
        aria-label={unread > 0 ? t('notifications.bellUnread', { count: unread }) : t('notifications.bell')}
      >
        <Bell size={15} aria-hidden="true" />
        {unread > 0 && (
          <span aria-hidden="true" style={{
            position: 'absolute', top: -4, right: -4,
            background: BRAND, color: 'var(--kt-bg)',
            borderRadius: 0, fontSize: 12, fontWeight: 500,
            width: 16, height: 16,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            border: `1px solid ${DARK.bg}`,
          }}>
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {/* Panel */}
      {open && (
        <div className="kt-notification-panel" style={{
          position: 'absolute', top: 42, right: 0,
          width: 340, maxWidth: 'calc(100vw - 24px)', maxHeight: 480,
          background: '#1f1f1f', border: '1px solid color-mix(in srgb, var(--kt-hit) 18%, transparent)', borderRadius: 0,
          boxShadow: '10px 10px 0 rgba(0,0,0,0.42)',
          display: 'flex', flexDirection: 'column',
          overflow: 'hidden',
        }}>
          {/* Header */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px 14px', borderBottom: '1px solid rgba(var(--kt-ink-rgb), 0.06)' }}>
            <span style={{ fontWeight: 500, fontSize: 14 }}>{t('notifications.title')}</span>
            <div style={{ display: 'flex', gap: 6 }}>
              {unread > 0 && (
                <button
                  onClick={() => markAll.mutate()}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', color: BRAND, fontSize: 13, padding: '2px 6px', borderRadius: 0 }}
                  title={t('notifications.markAllRead')}
                >
                  <Check size={11} style={{ verticalAlign: 'middle' }} /> {t('notifications.markAllRead')}
                </button>
              )}
            </div>
          </div>

          {/* List */}
          <div style={{ flex: 1, overflowY: 'auto' }}>
            {notifications.length === 0 ? (
              <div style={{ padding: 32, textAlign: 'center', color: 'var(--kt-muted)' }}>
                <Bell size={24} style={{ marginBottom: 8, opacity: 0.3 }} />
                <div style={{ fontSize: 13.5 }}>{t('notifications.empty')}</div>
              </div>
            ) : (
              notifications.map(n => (
                <div
                  key={n.id}
                  onClick={() => handleClickNotif(n)}
                  style={{
                    display: 'flex', alignItems: 'flex-start', gap: 10, padding: '10px 14px',
                    borderBottom: '1px solid rgba(var(--kt-ink-rgb), 0.04)',
                    cursor: n.link ? 'pointer' : 'default',
                    background: n.read ? 'transparent' : 'color-mix(in srgb, var(--kt-hit) 5%, transparent)',
                    transition: 'background 0.1s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background = 'rgba(var(--kt-ink-rgb), 0.076)' }}
                  onMouseLeave={e => { e.currentTarget.style.background = n.read ? 'transparent' : 'color-mix(in srgb, var(--kt-hit) 5%, transparent)' }}
                >
                  <div style={{ marginTop: 2, flexShrink: 0 }}>
                    {TYPE_ICON[n.type] || <Bell size={13} style={{ color: 'var(--kt-muted)' }} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, color: n.read ? '#6b7280' : DARK.text, lineHeight: 1.4 }}>
                      {n.message}
                    </div>
                    <div style={{ fontSize: 13, color: 'var(--kt-muted)', marginTop: 2 }}>{timeAgo(n.created_at, t)}</div>
                  </div>
                  {!n.read && (
                    <div style={{ width: 6, height: 6, borderRadius: 0, background: BRAND, flexShrink: 0, marginTop: 4 }} />
                  )}
                  <button
                    onClick={e => { e.stopPropagation(); dismiss.mutate(n.id) }}
                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'var(--kt-muted)', padding: 2, flexShrink: 0 }}
                  >
                    <X size={11} />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  )
}
