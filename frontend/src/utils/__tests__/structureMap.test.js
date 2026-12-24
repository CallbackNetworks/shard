import { describe, expect, it } from 'vitest'
import { taskRisk } from '../structureMap'

const now = new Date('2026-06-28T12:00:00Z')

describe('structureMap', () => {
  it('classifies task risk in priority order', () => {
    expect(taskRisk({ status: 'failed', due_date: '2026-06-27T12:00:00Z' }, now)).toBe('failed')
    expect(taskRisk({ status: 'todo', due_date: '2026-06-27T12:00:00Z' }, now)).toBe('overdue')
    expect(taskRisk({ status: 'todo', priority: 'high' }, now)).toBe('priority')
    expect(taskRisk({ status: 'in_progress' }, now)).toBe('active')
    expect(taskRisk({ status: 'todo' }, now)).toBe('normal')
  })
})
