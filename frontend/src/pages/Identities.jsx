import { useState } from 'react'
import { qk } from '../api/queryKeys'
import { useTranslation } from 'react-i18next'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Edit3, Trash2, Link2, Unlink, Shield } from 'lucide-react'
import {
  getIdentities, createIdentity, deleteIdentity, getNode, getNodeTypes,
  getProjects, linkProjectIdentity, unlinkProjectIdentity,
} from '../api/client'
import { BRAND, DARK } from '../constants/theme'
import NodeShareFacet from '../components/NodeShareFacet'
import NodeRelationsPanel from '../components/NodeRelationsPanel'
import NodeFieldsPanel from '../components/NodeFieldsPanel'
import EmptyState from '../components/shared/EmptyState'

// Editing an identity is the shared field editor (ADR-0074): name, colour, avatar and
// description are all declared by the identity type, so the form this replaced was a
// second implementation of a form the app already has. It reads the node itself rather
// than the enriched IdentityOut — a column field's value lives on the node.
function IdentityFields({ identityId, onDone }) {
  const { t } = useTranslation()
  const { data: node } = useQuery({ queryKey: qk.node(identityId), queryFn: () => getNode(identityId) })
  const { data: nodeTypes = [] } = useQuery({ queryKey: qk.nodeTypes(), queryFn: getNodeTypes, staleTime: 300000 })
  const typeMeta = nodeTypes.find(nt => nt.key === 'identity')

  if (!node) return <p className="kt-muted" style={{ padding: 12 }}>{t('loading')}</p>
  return (
    <div style={{ marginTop: 12 }}>
      <NodeFieldsPanel node={node} typeMeta={typeMeta}
        invalidateKeys={[['identities'], ['projects'], ['node', identityId]]} />
      <button onClick={onDone} className="kt-btn">{t('close')}</button>
    </div>
  )
}


// Creating one only needs a name; everything else is filled in the editor above, which
// cannot run until the node exists.
function NewIdentity({ onCreate, onCancel, pending }) {
  const { t } = useTranslation()
  const [name, setName] = useState('')
  return (
    <div className="kt-panel" style={{ padding: 16, marginBottom: 16, display: 'flex', gap: 8, alignItems: 'center' }}>
      <input
        className="kt-input" style={{ flex: '1 1 240px' }} autoFocus
        value={name} onChange={e => setName(e.target.value)}
        placeholder={t('identities.namePlaceholder')}
        aria-label={t('name')}
        onKeyDown={e => { if (e.key === 'Enter' && name.trim()) onCreate(name.trim()) }}
      />
      <button onClick={() => onCreate(name.trim())} disabled={!name.trim() || pending}
        className="kt-btn kt-btn-primary">{t('create')}</button>
      <button onClick={onCancel} className="kt-btn">{t('cancel')}</button>
    </div>
  )
}


export default function Identities() {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const { data: identities = [], isLoading } = useQuery({ queryKey: qk.identities(), queryFn: getIdentities })
  const { data: projects = [] } = useQuery({ queryKey: qk.projects(), queryFn: getProjects })
  const [showCreate, setShowCreate] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [linkingId, setLinkingId] = useState(null)
  const [settingsId, setSettingsId] = useState(null)

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: qk.identities() })
    qc.invalidateQueries({ queryKey: qk.projects() })
  }

  const createMut = useMutation({
    mutationFn: (name) => createIdentity({ name }),
    onSuccess: (created) => {
      invalidate()
      setShowCreate(false)
      // Straight into the editor: a new identity has a name and nothing else yet.
      if (created?.id) setEditingId(created.id)
    },
  })
  const deleteMut = useMutation({ mutationFn: deleteIdentity, onSuccess: invalidate })
  const linkMut = useMutation({
    mutationFn: ({ identityId, projectId }) => linkProjectIdentity(identityId, projectId),
    onSuccess: invalidate,
  })
  const unlinkMut = useMutation({
    mutationFn: ({ identityId, projectId }) => unlinkProjectIdentity(identityId, projectId),
    onSuccess: invalidate,
  })
  const linkedProjectIds = (identityId) => {
    const linked = new Set()
    for (const p of projects) {
      if (p.identities?.some(i => i.id === identityId)) linked.add(p.id)
    }
    return linked
  }

  if (isLoading) return <p className="kt-muted" style={{ padding: 24 }}>{t('loading')}</p>

  return (
    <div className="kt-page">
      <div className="kt-page-header">
        <div className="kt-page-heading">
          <h1 className="kt-page-title">{t('identities.title')}</h1>
          <p className="kt-page-subtitle">{t('identities.subtitle')}</p>
        </div>
        <button onClick={() => setShowCreate(true)}
          data-tour="identities-new"
          className="kt-btn kt-btn-primary">
          {t('identities.new')}
        </button>
      </div>

      {showCreate && (
        <NewIdentity
          onCreate={name => createMut.mutate(name)}
          onCancel={() => setShowCreate(false)}
          pending={createMut.isPending}
        />
      )}

      {identities.length === 0 && !showCreate ? (
        <EmptyState message={t('identities.empty')} hint={t('identities.emptyHint')} />
      ) : (
        <div className="kt-stack" data-tour="identities-list" style={{ gap: 12 }}>
          {identities.map(identity => {
            const linked = linkedProjectIds(identity.id)
            const isEditing = editingId === identity.id
            const isLinking = linkingId === identity.id

            return (
              <div key={identity.id} className="kt-card">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <div style={{
                    width: 40, height: 40, borderRadius: 0, background: identity.color,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    color: '#fff', fontWeight: 500, fontSize: identity.avatar?.length > 1 ? 16 : 18,
                    flexShrink: 0,
                  }}>
                    {identity.avatar || identity.name.charAt(0).toUpperCase()}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontWeight: 500, fontSize: 16, color: DARK.text }}>{identity.name}</div>
                    {identity.description && (
                      <div style={{ fontSize: 14, color: 'var(--kt-muted)', marginTop: 2 }}>{identity.description}</div>
                    )}
                  </div>
                  <span className="kt-badge" style={{ color: 'var(--kt-muted)' }}>
                    {t('identities.projectCount', { count: identity.project_count })}
                  </span>
                  <div style={{ display: 'flex', gap: 10 }}>
                    {/* Share link, calendar link, rotate, PIN, expiry, guest notes and
                        view count all live in the one share panel behind this button. */}
                    <button onClick={() => setSettingsId(settingsId === identity.id ? null : identity.id)}
                      title={t('identities.settings')} aria-label={t('identities.settings')}
                      className="kt-icon-btn" style={{ color: settingsId === identity.id ? BRAND : undefined }}>
                      <Shield size={13} />
                    </button>
                    <button onClick={() => setLinkingId(isLinking ? null : identity.id)}
                      title={t('identities.projects')} aria-label={t('identities.projects')}
                      className="kt-icon-btn" style={{ color: isLinking ? BRAND : undefined }}>
                      <Link2 size={13} />
                    </button>
                    <button onClick={() => setEditingId(identity.id)}
                      title={t('edit')} aria-label={t('edit')}
                      className="kt-icon-btn">
                      <Edit3 size={13} />
                    </button>
                    <button onClick={() => { if (confirm(`Delete persona "${identity.name}"?`)) deleteMut.mutate(identity.id) }}
                      title={t('delete')} aria-label={t('delete')}
                      className="kt-icon-btn kt-icon-btn-danger">
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>

                {/* Linked projects */}
                {linked.size > 0 && !isLinking && (
                  <div style={{ display: 'flex', gap: '4px 18px', marginTop: 10, flexWrap: 'wrap' }}>
                    {projects.filter(p => linked.has(p.id)).map(p => (
                      <span key={p.id} style={{
                        fontSize: 14, color: 'var(--kt-muted)',
                      }}>
                        {p.name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Fields — the shared editor (ADR-0074), not a second form. */}
                {isEditing && (
                  <IdentityFields identityId={identity.id} onDone={() => setEditingId(null)} />
                )}

                {/* Share settings panel — the same component every other shareable
                    node uses (ADR-0070); an identity's list read holds the share
                    state flattened, which the facet reads directly. */}
                {settingsId === identity.id && (
                  <div style={{ marginTop: 12 }}>
                    <NodeShareFacet node={identity} subscribable invalidateKeys={[['identities']]} />
                  </div>
                )}

                {/* Project linking panel */}
                {isLinking && (
                  <div className="kt-panel" style={{ marginTop: 12, padding: '12px 16px' }}>
                    <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 8, color: DARK.text }}>{t('identities.linkUnlinkProjects')}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {projects.map(p => {
                        const isLinked = linked.has(p.id)
                        return (
                          <button key={p.id}
                            onClick={() => isLinked
                              ? unlinkMut.mutate({ identityId: identity.id, projectId: p.id })
                              : linkMut.mutate({ identityId: identity.id, projectId: p.id })
                            }
                            style={{
                              display: 'flex', alignItems: 'center', gap: 4,
                              fontSize: 13.5, padding: '4px 10px', borderRadius: 0, cursor: 'pointer',
                              background: isLinked ? identity.color + '18' : 'rgba(var(--kt-ink-rgb), 0.095)',
                              color: isLinked ? identity.color : 'rgba(var(--kt-ink-rgb), 0.4)',
                              border: isLinked ? `1px solid ${identity.color}55` : '1px solid rgba(var(--kt-ink-rgb), 0.1)',
                              fontWeight: isLinked ? 600 : 400,
                            }}
                          >
                            {isLinked ? <Unlink size={11} /> : <Link2 size={11} />}
                            {p.name}
                          </button>
                        )
                      })}
                    </div>

                    {/* Projects are one relation an identity has; `owns`, `contains`
                        and anything custom are the rest, and this card offered no way
                        to see or set them (ADR-0155). An identity card links nowhere,
                        so the Data page was the only door. */}
                    <div style={{ marginTop: 12 }}>
                      <NodeRelationsPanel
                        nodeId={identity.id}
                        nodeType={identity.type || 'identity'}
                        compact
                        collapsible
                        defaultOpen={false}
                        onChanged={() => qc.invalidateQueries({ queryKey: qk.identities() })}
                      />
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
