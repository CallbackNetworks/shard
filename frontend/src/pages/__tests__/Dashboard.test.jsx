import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { MemoryRouter, useLocation } from 'react-router'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k, o) => (o?.count != null ? `${k}:${o.count}` : k), i18n: { language: 'en' } }),
}))
const mockUseQuery = vi.fn()
vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args) => mockUseQuery(...args),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}))
vi.mock('../../api/client', () => ({
  createProject: vi.fn(), getAncestry: vi.fn(), getBulletin: vi.fn(), getDecisions: vi.fn(),
  getFinishedByProject: vi.fn(), getGoals: vi.fn(), getNodeTypes: vi.fn(), getProjects: vi.fn(),
}))
vi.mock('../../components/onboarding/OnboardingChecklist', () => ({ default: () => <div>first steps</div> }))

import Dashboard from '../Dashboard'

const projects = [{
  id: 'p1', name: 'Alpha', status: 'active', total_tasks: 4, done_tasks: 1,
  tasks: [
    { id: 'late', title: 'Late issue', status: 'todo', priority: 'medium', due_date: '2026-01-01T00:00:00Z' },
    { id: 'motion', title: 'Build flow', status: 'in_progress', priority: 'medium' },
    { id: 'wait', title: 'Queued review', status: 'queued', priority: 'low' },
    { id: 'done', title: 'Shipped change', status: 'done' },
  ],
}]

const Where = () => { const at = useLocation(); return <output>{at.pathname + at.search}</output> }

function setup({ at = '/', data = projects, failed = false } = {}) {
  // One stable object per key, as React Query gives: a fresh one per call would turn any
  // effect keyed on it into an endless loop.
  const results = {
    projects: { data: failed ? undefined : data, isLoading: false, isError: failed, refetch: vi.fn() },
    decisions: { data: [{ id: 'd1', decision_status: 'proposed' }, { id: 'd2', decision_status: 'accepted' }] },
    goals: { data: [{ id: 'g1', title: 'Grow', status: 'active', total_tasks: 3, done_tasks: 1, outlook: { state: 'slip', left: 2 } }] },
    bulletin: { data: { left: false, since: '2026-06-01T00:00:00Z', stories: [{ group: 'finished' }, { group: 'open' }] } },
  }
  const fallback = { data: undefined, isLoading: false }
  mockUseQuery.mockImplementation(({ queryKey }) => results[queryKey[0]] ?? fallback)
  return render(<MemoryRouter initialEntries={[at]}><Dashboard onNewTask={vi.fn()} /><Where /></MemoryRouter>)
}
const h1 = () => screen.getByRole('heading', { level: 1 }).textContent

describe('the Overview', () => {
  it('opens on the one thing to do', () => {
    setup()
    expect(h1()).toBe('Late issue')
    // Queued, low priority, no date: nothing pressing about it. Finished work is not next.
    expect(screen.queryByText('Queued review')).toBeNull()
    expect(screen.queryByText('Shipped change')).toBeNull()
  })

  it('links each number to the list it counted', () => {
    setup()
    expect(screen.getByText('scene.late:1').getAttribute('href')).toBe('/?tab=tasks&only=overdue')
    fireEvent.click(screen.getByText('scene.late:1'))
    expect(h1()).toBe('overview.tasks')
    expect(screen.getAllByText('Late issue')).toHaveLength(1)
    expect(screen.queryByText('Build flow')).toBeNull()
  })

  // Where a number about one project links to (ADR-0184): that project's tasks alone, one
  // press away from all of them.
  it('narrows the tasks to one project, and lets go of it', () => {
    const other = { ...projects[0], id: 'p2', name: 'Beta', tasks: [{ id: 'b1', title: 'Beta work', status: 'todo', created_at: '2020-01-01T00:00:00Z' }] }
    setup({ at: '/?tab=tasks&only=month_old&project=p2', data: [...projects, other] })
    expect(screen.getByText('Beta work')).toBeInTheDocument()
    expect(screen.getByText('overview.slice.month_old').querySelector('span').textContent).toBe('1')
    // It came with the link and it goes when it is let go of.
    fireEvent.click(screen.getByText('overview.slice.month_old'))
    expect(screen.queryByText('overview.slice.month_old')).toBeNull()
    expect(screen.getByText('overview.slice.all')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByText('Late issue')).toBeNull()
    fireEvent.click(screen.getByText('overview.unfocus'))
    expect(screen.getByText('Late issue')).toBeInTheDocument()
    expect(screen.getByRole('status', { hidden: true }).textContent).toBe('/?tab=tasks&only=all')
  })

  it('points at what waits on the other pages', () => {
    setup()
    const href = text => screen.getByText(text).getAttribute('href')
    expect([href('overview.decisions:1'), href('overview.goalsMiss:1'), href('overview.finishedDay:1')])
      .toEqual(['/decisions', '/goals?view=landing', '/activity'])
  })

  // A bookmark to a tab that is gone lands on the angle that answers it (ADR-0183).
  it.each([
    ['/?tab=compare', '/?tab=projects'], ['/?tab=progress', '/?tab=projects&sort=done'], ['/?tab=mywork', '/?tab=tasks&by=owner'],
  ])('%s lands on %s', (at, to) => {
    setup({ at })
    expect(screen.getByText(to)).toBeTruthy()
  })

  it('takes the shortcut for a new project to the form', () => {
    setup({ at: '/?new=project' })
    expect(screen.getByText('overview.form.name')).toBeTruthy()
    fireEvent.click(screen.getByText('cancel'))
    expect(screen.queryByText('overview.form.name')).toBeNull()
  })

  it('offers an empty instance the first steps and no picture, and the form as the way in', () => {
    const { container } = setup({ data: [] })
    expect(h1()).toBe('scene.clear')
    expect(screen.getByText('first steps')).toBeTruthy()
    expect(container.querySelector('[data-scene-root]')).toBeNull()
    expect(screen.queryByText('scene.nothingLate')).toBeNull()

    fireEvent.click(screen.getByText('overview.projects'))
    expect(screen.getByText('overview.noProjects')).toBeTruthy()
    expect(screen.getByText('overview.form.name')).toBeTruthy()
    // One door to one act: no list of steps, no second link, nothing to cancel back to.
    expect(['first steps', 'overview.newProject', 'cancel'].map(x => screen.queryByText(x))).toEqual([null, null, null])
  })

  it('says the work did not load instead of saying there is none', () => {
    setup({ failed: true })
    expect(h1()).toBe('overview.error')
  })
})
