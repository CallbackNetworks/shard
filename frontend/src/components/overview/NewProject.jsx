import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { useQueryClient } from '@tanstack/react-query'
import { createProject } from '../../api/client'
import { qk } from '../../api/queryKeys'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'
import { nodeHref } from '../../utils/nodeHref'
import s from './Overview.module.css'

/** Name a project and go to it: an empty project is a row that says nothing yet. */
export default function NewProject({ asked = true, onClose }) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const types = useNodeTypeMap()
  const client = useQueryClient()
  const field = useRef(null)
  const [name, setName] = useState('')
  const [about, setAbout] = useState('')
  const [busy, setBusy] = useState(false)
  const [wrong, setWrong] = useState('')
  const save = async e => {
    e.preventDefault()
    if (busy) return
    if (!name.trim()) { setWrong(t('overview.form.needName')); field.current?.focus(); return }
    setBusy(true)
    try {
      const made = await createProject({ name: name.trim(), description: about.trim() || undefined })
      client.invalidateQueries({ queryKey: qk.projects() })
      navigate(nodeHref({ id: made.id, type: 'project' }, types))
    } catch {
      setWrong(t('overview.form.failed'))
      setBusy(false)
    }
  }
  return (
    <form className={s.form} onSubmit={save} onKeyDown={e => { if (e.key === 'Escape') onClose?.() }}>
      <label>{t('overview.form.name')}<input ref={field} autoFocus={asked} value={name} aria-invalid={!!wrong || undefined} aria-describedby="new-project-wrong" onChange={e => { setName(e.target.value); setWrong('') }} /></label>
      <label>{t('overview.form.about')}<input value={about} onChange={e => setAbout(e.target.value)} /></label>
      <button type="submit" className={s.save} disabled={busy}>{busy ? t('creating') : t('create')}</button>
      {onClose && <button type="button" className={s.link} onClick={onClose}>{t('cancel')}</button>}
      <p role="alert" id="new-project-wrong">{wrong}</p>
    </form>
  )
}
