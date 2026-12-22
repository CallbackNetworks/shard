import { useMemo, useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  useSensor,
  useSensors,
  closestCenter,
  useDroppable,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
  useSortable,
  arrayMove,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { STATUS_COLS } from '../constants/theme'
import { LabelChip, TypeBadge } from './TaskIcons'
import { isOverdue } from '../utils/overdue'
import { parentIndex } from '../utils/taskTree'
import s from './BoardView.module.css'

const DAY_MS = 864e5

function CardContent({ task, parent, active, onUpdate, onDelete }) {
  const { t, i18n } = useTranslation()
  const late = isOverdue(task) ? Math.max(1, Math.floor((Date.now() - new Date(task.due_date).getTime()) / DAY_MS)) : 0
  const tone = task.status === 'done' ? s.done : task.priority === 'high' ? s.high : ''

  return (
    <>
      <div className={`${s.title} ${tone}`}>{task.title}</div>
      <div className={s.meta}>
        {task.due_date && <span>{new Date(task.due_date).toLocaleDateString(i18n?.language, { month: 'short', day: 'numeric' })}</span>}
        {late > 0 && <span className={s.late}>{t('dashboard.reasonOverdue', { count: late })}</span>}
        {/* A subtask is on the board too (ADR-0094), so the card says what it is part
            of: an unattributed card is how ten pieces of one job read as ten jobs. */}
        {parent && <span>{t('board.partOf', { title: parent.title })}</span>}
        {(task.assigned_agent_name || task.assignee) && <span>{task.assigned_agent_name || task.assignee}</span>}
        <TypeBadge type={task.type} />
        {(task.labels || []).map(lb => <LabelChip key={lb.id} label={lb} />)}
        {active && (
          <span className={s.tools}>
            <select
              value={task.status}
              aria-label={t('status')}
              onChange={e => onUpdate(task.id, { status: e.target.value })}
              onPointerDown={e => e.stopPropagation()}
            >
              {STATUS_COLS.map(c => <option key={c.key} value={c.key}>{t(c.labelKey)}</option>)}
            </select>
            <button
              type="button"
              aria-label={t('delete')}
              onPointerDown={e => e.stopPropagation()}
              onClick={() => { if (confirm(t('issue.deleteConfirm', { title: task.title }))) onDelete(task.id) }}
            >
              <Trash2 size={13} />
            </button>
          </span>
        )}
      </div>
    </>
  )
}

function SortableBoardCard({ task, parent, onUpdate, onDelete, onHover }) {
  const [active, setActive] = useState(false)
  const {
    attributes, listeners, setNodeRef, transform, transition, isDragging,
  } = useSortable({ id: task.id, data: { task } })

  const enter = () => { setActive(true); onHover?.(task.id) }
  const leave = () => { setActive(false); onHover?.(null) }
  return (
    <div
      ref={setNodeRef}
      data-focus-id={task.id}
      className={s.card}
      {...listeners}
      {...attributes}
      onMouseEnter={enter}
      onMouseLeave={leave}
      onFocus={enter}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) leave() }}
      style={{ transform: CSS.Transform.toString(transform), transition: isDragging ? 'none' : transition, opacity: isDragging ? 0.3 : 1 }}
    >
      <CardContent task={task} parent={parent} active={active} onUpdate={onUpdate} onDelete={onDelete} />
    </div>
  )
}

function DroppableColumn({ col, tasks, parents, onUpdate, onDelete, onHover, isOver, wipLimit }) {
  const { t } = useTranslation()
  const { setNodeRef } = useDroppable({ id: col.key })
  return (
    <section>
      <h2 className={s.head}>
        {t(col.labelKey)}
        <span className={wipLimit && tasks.length > wipLimit ? s.over : undefined}>{tasks.length}{wipLimit ? ` / ${wipLimit}` : ''}</span>
      </h2>
      <SortableContext items={tasks.map(task => task.id)} strategy={verticalListSortingStrategy}>
        <div ref={setNodeRef} className={`${s.drop} ${isOver ? s.dropOver : ''}`}>
          {tasks.map(task => (
            <SortableBoardCard key={task.id} task={task} parent={parents?.get(task.id)} onUpdate={onUpdate} onDelete={onDelete} onHover={onHover} />
          ))}
          {tasks.length === 0 && !isOver && <div className={s.empty}>{t('board.noIssues')}</div>}
        </div>
      </SortableContext>
    </section>
  )
}

export default function BoardView({ tasks, onUpdate, onDelete, onReorder, onHover, wipLimits = {} }) {
  const [activeTask, setActiveTask] = useState(null)
  const [overColumn, setOverColumn] = useState(null)
  // Subtasks are cards like any other (ADR-0094); this is only how each one names the
  // work it belongs to. Resolved within the visible set, so a filtered-out parent leaves
  // its children on the board unattributed rather than removing them.
  const parents = useMemo(() => parentIndex(tasks), [tasks])

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } })
  )

  const handleDragStart = (event) => {
    const task = event.active.data.current?.task
    if (task) setActiveTask(task)
  }

  const handleDragOver = (event) => {
    const overId = event.over?.id
    if (overId && STATUS_COLS.some(c => c.key === overId)) {
      setOverColumn(overId)
    } else if (overId) {
      const overTask = tasks.find(t => t.id === overId)
      setOverColumn(overTask?.status || null)
    } else {
      setOverColumn(null)
    }
  }

  const handleDragEnd = (event) => {
    const { active, over } = event
    setActiveTask(null)
    setOverColumn(null)

    if (!over) return

    const task = active.data.current?.task
    if (!task) return

    const isOverAColumn = STATUS_COLS.some(c => c.key === over.id)
    const overTask = tasks.find(t => t.id === over.id)
    const targetStatus = isOverAColumn ? over.id : overTask?.status

    if (!targetStatus) return

    if (targetStatus !== task.status) {
      // Cross-column drag: change status
      onUpdate(task.id, { status: targetStatus })
    } else if (!isOverAColumn && active.id !== over.id && onReorder) {
      // Same-column drag: reorder
      const colTasks = tasks
        .filter(t => t.status === task.status)
        .slice()
        .sort((a, b) => a.position - b.position)
      const oldIdx = colTasks.findIndex(t => t.id === active.id)
      const newIdx = colTasks.findIndex(t => t.id === over.id)
      if (oldIdx !== -1 && newIdx !== -1 && oldIdx !== newIdx) {
        const reordered = arrayMove(colTasks, oldIdx, newIdx)
        onReorder(reordered.map(t => t.id))
      }
    }
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCenter}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
    >
      <div className={s.board}>
        {STATUS_COLS.map(col => (
          <DroppableColumn
            key={col.key}
            col={col}
            parents={parents}
            tasks={tasks.filter(task => task.status === col.key).sort((a, b) => a.position - b.position)}
            onUpdate={onUpdate}
            onDelete={onDelete}
            onHover={onHover}
            isOver={overColumn === col.key}
            wipLimit={wipLimits[col.key]}
          />
        ))}
      </div>
      <DragOverlay dropAnimation={null}>
        {activeTask && (
          <div className={s.lifted}>
            <CardContent task={activeTask} parent={parents.get(activeTask.id)} />
          </div>
        )}
      </DragOverlay>
    </DndContext>
  )
}
