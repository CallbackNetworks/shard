import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../useScrollReveal', () => ({ default: () => [{ current: null }, true] }))

import ShareActivityFeed, { collapse, kindOf } from '../ShareActivityFeed'

const at = (day, time = '10:00') => `2026-11-${day}T${time}:00`
const entry = (action, detail, day, extra = {}) => ({ action, detail, created_at: at(day), project_id: 'p1', ...extra })

describe('kindOf', () => {
  it('sorts the engine vocabulary into what a visitor asks about', () => {
    expect(kindOf('task.status_changed')).toBe('progress')
    expect(kindOf('task.created')).toBe('created')
    expect(kindOf('comment.created')).toBe('comment')
    expect(kindOf('decision.created')).toBe('decision')
    expect(kindOf('rule.executed')).toBe('automation')
    expect(kindOf('task.webhook_secret_rotated')).toBe('system')
  })
})

describe('collapse', () => {
  it('folds back-to-back identical entries into one with a count', () => {
    const items = collapse([
      entry('comment.created', 'Comment added', '20', { project_id: 'a' }),
      entry('comment.created', 'Comment added', '20', { project_id: 'b' }),
      entry('task.created', 'Task X created', '20'),
    ])
    expect(items.map(i => i.n)).toEqual([2, 1])
    expect([...items[0].projects]).toEqual(['a', 'b'])
  })
})

describe('ShareActivityFeed', () => {
  it('renders nothing when only share views were logged', () => {
    const { container } = render(<ShareActivityFeed activity={[entry('share.viewed', 'viewed', '20')]} />)
    expect(container.firstChild).toBeNull()
  })

  it('narrows the log to one kind when its count is picked', () => {
    render(<ShareActivityFeed activity={[
      entry('task.status_changed', 'changed from todo to done', '20'),
      entry('comment.created', 'Comment added', '12'),
    ]} />)
    fireEvent.click(screen.getByRole('button', { name: /discussion/i }))
    expect(screen.queryByText('changed from todo to done')).toBeNull()
    expect(screen.getByText('Comment added')).toBeTruthy()
  })

  it('folds automation behind a toggle rather than listing it beside the work', () => {
    render(<ShareActivityFeed activity={[
      entry('task.status_changed', 'changed from todo to done', '20'),
      entry('rule.executed', 'Rule ran', '20'),
    ]} />)
    expect(screen.queryByText('Rule ran')).toBeNull()
    fireEvent.click(screen.getByText('+ 1 automation & system event'))
    expect(screen.getByText('Rule ran')).toBeTruthy()
  })
})
