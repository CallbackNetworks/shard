import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import s from '../../pages/Dashboard.module.css'
import { nodeHref } from '../../utils/nodeHref'
import { countOverdue } from '../../utils/overdue'
import { useNodeTypeMap } from '../../hooks/useNodeTypeMap'

/**
 * One project as a row: what it is, what is wrong with it, how far along (ADR-0176).
 *
 * It was a card with a tinted square, a glow, a bar and an "Active" chip that every
 * card in an active list carried. The row keeps the two facts that differ between
 * projects and says them in words.
 */
export default function ProjectCard({ project, owners = [], showOwners = true, onDelete }) {
  const { t } = useTranslation()
  const typeByKey = useNodeTypeMap()
  const late = countOverdue(project.tasks)
  const failed = (project.tasks || []).filter(task => task.status === 'failed').length
  // Named, never merely tinted: a colour is not a label (ADR-0094).
  const whose = showOwners ? owners.map(o => o.title).join(', ') : ''
  const about = [whose, project.description].filter(Boolean).join('. ')

  return (
    <div className={s.projectCard}>
      <Link to={nodeHref({ id: project.id, type: 'project' }, typeByKey)} className={s.cardTitle} title={about || undefined}>
        {project.name}
        {about && <span className={s.cardDescription}>{about}</span>}
      </Link>
      <span className={s.cardNote}>
        {late > 0 && <span className={s.late}>{t('scene.late', { count: late })}</span>}
        {late > 0 && failed > 0 && t('scene.comma')}
        {failed > 0 && <span className={s.failed}>{t('scene.failed', { count: failed })}</span>}
      </span>
      <span className={s.cardDone}>
        {project.status === 'archived'
          ? t('archived')
          : project.total_tasks ? t('scene.doneOf', { done: project.done_tasks, total: project.total_tasks }) : t('scene.noTasks')}
      </span>
      <button
        type="button"
        className={s.deleteBtn}
        aria-label={t('scene.deleteNamed', { name: project.name })}
        onClick={() => { if (confirm(t('scene.confirmDelete', { name: project.name }))) onDelete(project.id) }}
      >
        {t('delete')}
      </button>
    </div>
  )
}
