import { describe, expect, it } from 'vitest'
import { projectRows, shortTitle, taskGroups } from '../overviewRows'
import { foldTasks } from '../workUnits'

const NOW = new Date('2026-12-21T12:00:00Z')
const days = n => new Date(NOW.getTime() + n * 864e5).toISOString()
const P = (id, total, done, tasks = []) => ({ id, name: id, total_tasks: total, done_tasks: done, tasks })
const late = id => ({ id, title: id, status: 'todo', due_date: days(-2) })
const failed = id => ({ id, title: id, status: 'failed' })

describe('project rows', () => {
  const projects = [P('calm', 4, 4), P('late', 4, 2, [late('a'), late('b')]), P('broken', 4, 0, [failed('c')]), P('empty', 0, 0)]
  const order = sort => projectRows(projects, { sort, now: NOW }).work.map(p => p.id)

  it('puts the ones in trouble first, and can be asked for another order', () => {
    expect(order('late')).toEqual(['late', 'broken', 'calm'])
    expect(order('failed')).toEqual(['broken', 'late', 'calm'])
    expect(order('done')).toEqual(['broken', 'late', 'calm'])
  })

  it('keeps projects with no tasks apart', () => {
    expect(projectRows(projects, { now: NOW }).none.map(p => p.id)).toEqual(['empty'])
  })
})

describe('task groups', () => {
  const task = (id, projectId, due, parent) => ({ id, title: id, projectId, projectName: projectId, parent_id: parent, status: 'todo', due_date: due === null ? null : days(due) })
  const units = foldTasks([task('a', 'one', -1), task('b', 'two', -9), task('c', 'two', -3), task('d', 'two', null)], NOW)

  it('groups by project, the biggest first and the longest late on top', () => {
    const groups = taskGroups(units, { by: 'project' })
    expect(groups.map(g => [g.name, g.units.map(u => u.id)])).toEqual([['two', ['b', 'c', 'd']], ['one', ['a']]])
  })

  it('puts two projects of one owner under one heading', () => {
    expect(taskGroups(units, { by: 'owner', ownerOf: () => 'Ann' })).toHaveLength(1)
  })

  it('is one list by date, the oldest first and undated last', () => {
    const [group] = taskGroups(units, { by: 'date' })
    expect(group.name).toBe('')
    expect(group.units.map(u => u.id)).toEqual(['b', 'c', 'a', 'd'])
  })
})

it('counts what the containers under a project hold as the project’s', () => {
  const p = { ...P('platform', 2, 0, [late('a')]), nested_tasks: [late('b')] }
  expect(projectRows([p], { now: NOW }).work[0].late).toBe(2)
})

it('drops a project name repeated in the title, and no tag of the title’s own', () => {
  expect(shortTitle({ projectName: '[Demo] Payments', title: '[WIP] Queue' })).toBe('[WIP] Queue')
  expect(shortTitle({ projectName: '[Demo] Payments', title: '[Demo] Payments: fix the queue' })).toBe('Fix the queue')
  expect(shortTitle({ projectName: 'Payments', title: 'Payments: ' })).toBe('Payments: ')
})
