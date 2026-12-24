import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router'

/**
 * The Overview's entries reach what they name (ADR-0147).
 *
 * The defect this guards was never one broken link — it was that most of the page had no
 * links at all, and nothing failed, because un-clickable text is not an error. So every
 * angle is exercised: an entry that names a record is a link to that record.
 */
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k, o) => (o?.count != null ? `${k}:${o.count}` : k), i18n: { language: 'en' } }),
}))
vi.mock('../../../hooks/useNodeTypeMap', () => ({ useNodeTypeMap: () => new Map([['project', { key: 'project', roles: ['container'] }]]) }))
vi.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: { projects: { p1: [...Array(55).fill(0), 2] } } }) }))

import OverviewScene from '../OverviewScene'
import ProjectRows from '../ProjectRows'
import TaskRows from '../TaskRows'
import { deriveCommandCenter } from '../../../utils/commandCenter'

const from = days => new Date(Date.now() + days * 864e5).toISOString()
const projects = [{
  id: 'p1', name: 'Alpha', status: 'active', total_tasks: 4, done_tasks: 1,
  tasks: [
    { id: 't-late', title: 'Late task', status: 'todo', priority: 'high', due_date: from(-3) },
    { id: 't-step', title: 'A step of it', status: 'todo', parent_id: 't-late', due_date: from(-9) },
    { id: 't-soon', title: 'Soon task', status: 'todo', priority: 'medium', due_date: from(2) },
    { id: 't-run', title: 'Running task', status: 'in_progress', priority: 'medium', assignee: 'Ann' },
  ],
}, { id: 'p2', name: 'Bare', status: 'active', total_tasks: 0, tasks: [] }]
const command = deriveCommandCenter(projects)
const wrap = ui => render(<MemoryRouter>{ui}</MemoryRouter>)
const hrefOf = text => screen.getByText(text).closest('a')?.getAttribute('href') ?? null

describe('Now', () => {
  it('the large statement opens its task', () => {
    wrap(<OverviewScene projects={projects} command={command} />)
    expect(hrefOf('Late task')).toBe('/projects/p1?focus=t-late')
  })
  it('the rows beside it are links even though a click brings them up', () => {
    wrap(<OverviewScene projects={projects} command={command} />)
    expect(hrefOf('Soon task')).toBe('/projects/p1?focus=t-soon')
    fireEvent.click(screen.getByText('Soon task'))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Soon task')
    expect(hrefOf('Late task')).toBe('/projects/p1?focus=t-late')
  })
  it('says so in words when there is nothing to do, and offers the first steps', () => {
    const none = [projects[1]]
    wrap(<OverviewScene projects={none} command={deriveCommandCenter(none)} start={<p>first steps</p>} />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('scene.clear')
    expect(screen.getByText('first steps')).toBeTruthy()
  })
})

describe('Projects', () => {
  const page = (more = {}) => wrap(<ProjectRows projects={projects} archived={[{ id: 'p3', name: 'Old', tasks: [] }]} owners={{ p1: 'Ann' }} now={new Date()} sort="late" onSort={() => {}} onNew={() => {}} {...more} />)

  it('a row opens its project and counts a task and its subtask once', () => {
    page()
    expect(hrefOf('Alpha')).toBe('/projects/p1')
    expect(screen.getByText('Alpha').closest('a').textContent).toContain('1 overview.lateWord')
  })
  it('keeps empty and archived projects behind a line that opens them', () => {
    page()
    expect(screen.queryByText('Bare')).toBeNull()
    screen.getAllByText('overview.show').forEach(button => fireEvent.click(button))
    expect([hrefOf('Bare'), hrefOf('Old')]).toEqual(['/projects/p2', '/projects/p3'])
  })
  it('its headings are what the list can be ordered by', () => {
    const onSort = vi.fn()
    page({ onSort })
    fireEvent.click(screen.getByText('overview.colFailed'))
    expect(onSort).toHaveBeenCalledWith('failed')
  })
})

describe('Tasks', () => {
  const page = (more = {}) => wrap(<TaskRows units={command.units} owners={{ p1: 'Ann' }} only="next_up" by="project" now={Date.now()} onOnly={() => {}} onBy={() => {}} {...more} />)

  it('a row opens its task, and says how its subtasks stand', () => {
    page()
    expect(hrefOf('Late task')).toBe('/projects/p1?focus=t-late')
    expect(screen.getByText('Late task').textContent).toBe('Late taskscene.commaoverview.subs.late:1')
    expect(screen.queryByText('A step of it')).toBeNull()
  })
  it('each choice shows the size of the list it opens, and an empty one cannot be pressed', () => {
    const onOnly = vi.fn()
    page({ onOnly })
    const button = name => screen.getByText(name).closest('button')
    expect(button('overview.slice.nobody').textContent).toBe('overview.slice.nobody2')
    expect(button('overview.slice.failed').disabled).toBe(true)
    fireEvent.click(button('overview.slice.nobody'))
    expect(onOnly).toHaveBeenCalledWith('nobody')
  })
})
