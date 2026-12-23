import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Activity from '../Activity'
import { getActivity, getBulletin, getProjects } from '../../api/client'

vi.mock('../../api/client', async (original) => ({
  ...(await original()), getActivity: vi.fn(), getBulletin: vi.fn(), getProjects: vi.fn(),
  getActivityWatches: vi.fn(async () => []), getNodeTypes: vi.fn(async () => []), getRuleVocabulary: vi.fn(async () => ({})),
}))

const HOUR = 3600e3
const ago = h => new Date(Date.now() - h * HOUR).toISOString()
const story = (id, group, kind, extra = {}) => ({
  id, type: 'task', title: `Task ${id}`, group, kind, at: ago(3), hand: 'agent', name: 'claude',
  project_id: 'p1', project_name: 'Relay', failures: 0, comments: 0, events: 1, ...extra,
})
const day = (you, agents) => ({ date: '2026-12-01', you, agents, others: 0 })
const bulletin = (extra = {}) => ({
  since: ago(15), left: true, generated_at: ago(0), truncated: false,
  stories: [
    story('broken', 'needs_you', 'failed', { hand: 'ci', name: 'CI' }),
    story('late', 'needs_you', 'late', { hand: 'automation', name: '' }),
    story('done', 'finished', 'done', { failures: 1 }),
    story('going', 'open', 'working', { comments: 4 }),
  ],
  events: [
    { id: 'e2', at: ago(3), hand: 'ci', name: 'CI', action: 'task.status_changed', status: 'failed', subject_id: 'broken', title: 'Task broken' },
    { id: 'e1', at: ago(9), hand: 'agent', name: 'claude', action: 'task.status_changed', status: 'in_progress', subject_id: 'done', title: 'Task done' },
  ],
  work: [
    { name: 'claude', subject_id: 'done', start: ago(9), end: ago(4), open: false },
    { name: 'claude', subject_id: 'going', start: ago(6), end: ago(0), open: true },
  ],
  finished: { days: [...Array(28).fill(day(3, 1)), ...Array(28).fill(day(2, 3))], agents: [{ name: 'claude', done: 84 }] },
  ...extra,
})

const Where = () => <output data-testid="where">{useLocation().search}</output>
function open(path = '/activity') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><Activity /><Where /></MemoryRouter>
    </QueryClientProvider>,
  )
}

beforeEach(() => {
  document.documentElement.setAttribute('data-motion', 'reduced')
  getProjects.mockResolvedValue([{ id: 'p1', name: 'Relay', status: 'active', tasks: [] }])
  getActivity.mockResolvedValue([])
  getBulletin.mockReset()
  getBulletin.mockResolvedValue(bulletin())
})

describe('the headlines', () => {
  it('opens on what needs you, with all of it in sight', async () => {
    open()
    expect(await screen.findByRole('heading', { level: 1, name: 'Task broken' })).toBeTruthy()
    expect(screen.getByText(/nobody has picked it up/)).toBeTruthy()
    const order = screen.getByRole('region', { name: 'Running order' })
    expect(within(order).getAllByRole('button').filter(b => b.hasAttribute('data-row')).map(b => b.textContent.slice(5))).toEqual([
      'Task brokenCI failed', 'Task lateLate', 'Task done', 'Task going',
    ])
    expect(within(order).getByText('Needs you').parentElement.textContent).toBe('Needs you2')
  })

  it('tells the story of the row that is pressed, and links into it', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Task broken' })
    fireEvent.click(screen.getByRole('button', { name: /Task going/ }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Task going' })).toBeTruthy()
    expect(screen.getByText('claude is on it and left 4 comments for you to read.')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Read the comments' }).getAttribute('href')).toBe('/projects/p1?focus=going')
    expect(screen.getByRole('link', { name: 'Relay' }).getAttribute('href')).toBe('/projects/p1')
  })

  it('plays nothing until it is asked to', async () => {
    open()
    const play = await screen.findByRole('button', { name: 'Play it through' })
    fireEvent.click(play)
    expect(screen.getByRole('button', { name: 'Pause' })).toBeTruthy()
  })

  it('says so when nothing happened', async () => {
    getBulletin.mockResolvedValue(bulletin({ stories: [], events: [], work: [] }))
    open()
    expect(await screen.findByRole('heading', { name: 'Nothing moved while you were away' })).toBeTruthy()
    expect(screen.queryByRole('region', { name: 'Running order' })).toBeNull()
  })

  it('offers to ask again when the server does not answer', async () => {
    getBulletin.mockRejectedValueOnce(new Error('down'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }))
    expect(await screen.findByRole('heading', { level: 1, name: 'Task broken' })).toBeTruthy()
  })
})

describe('the other angles', () => {
  it('keeps the angle in the address', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Task broken' })
    fireEvent.click(screen.getByRole('button', { name: 'Hour by hour' }))
    expect(screen.getByTestId('where').textContent).toBe('?view=night')
    fireEvent.click(screen.getByRole('button', { name: 'Headlines' }))
    expect(screen.getByTestId('where').textContent).toBe('')
  })

  it('hour by hour: moving the time says who was on what', async () => {
    open('/activity?view=night')
    expect(await screen.findByRole('heading', { name: 'claude had work open for 9 hours' })).toBeTruthy()
    const slider = screen.getByRole('slider', { name: 'A moment in time' })
    expect(slider.getAttribute('aria-valuetext')).toBe('Now')
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(slider.getAttribute('aria-valuetext')).toMatch(/Nobody had anything open/)
    for (let i = 0; i < 7; i++) fireEvent.keyDown(slider, { key: 'PageUp' })
    expect(slider.getAttribute('aria-valuetext')).toMatch(/claude: Task done, Task going\./)
  })

  it('who does the work: a share, and any day read out by keyboard', async () => {
    open('/activity?view=weeks')
    expect(await screen.findByRole('heading', { name: 'Agents now finish more of the work than you do' })).toBeTruthy()
    expect(screen.getByText('60')).toBeTruthy()
    expect(screen.getByText(/Four weeks earlier it was 25%/)).toBeTruthy()
    fireEvent.keyDown(screen.getByRole('slider'), { key: 'ArrowLeft' })
    expect(screen.getByText(/you finished 2, agents 3\./)).toBeTruthy()
  })
})

describe('the full log', () => {
  const row = (id, h, hand, extra = {}) => ({
    id, action: 'task.updated', detail: `Line ${id}`, created_at: ago(h), hand, hand_name: '', project_id: 'p1', task_id: 't', node_type: 'task', project_live: true, meta: null, ...extra,
  })

  it('marks where you left, and a line leads to what it is about', async () => {
    getActivity.mockResolvedValue([row('new', 2, 'agent'), row('mine', 16, 'you')])
    open('/activity?view=log')
    const line = await screen.findByText('Line new')
    expect(line.closest('a').getAttribute('href')).toBe('/projects/p1?focus=t')
    const log = screen.getByRole('region', { name: 'Full log' })
    expect(log.textContent.indexOf('Line new')).toBeLessThan(log.textContent.lastIndexOf('Since '))
    expect(log.textContent.lastIndexOf('Since ')).toBeLessThan(log.textContent.indexOf('Line mine'))
  })

  it('narrows to one hand, and to what needs you', async () => {
    getActivity.mockResolvedValue([row('new', 2, 'agent'), row('mine', 16, 'you')])
    open('/activity?view=log')
    await screen.findByText('Line new')
    fireEvent.click(screen.getByRole('button', { name: 'You' }))
    expect(screen.queryByText('Line new')).toBeNull()
    expect(screen.getByText('Line mine')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Needs you 2' }))
    // Going late writes no line, so this reads the stories and not the log.
    expect(screen.getByRole('heading', { name: '2 things need you' })).toBeTruthy()
    expect(screen.getByText('Task late').closest('a')).toBeTruthy()
  })

  it('goes further back on request', async () => {
    getActivity.mockImplementation(async ({ offset }) => (offset ? [row('old', 90, 'ci')] : [...Array(100)].map((_, i) => row(`n${i}`, 2, 'agent'))))
    open('/activity?view=log')
    await act(async () => fireEvent.click(await screen.findByRole('button', { name: 'Show earlier' })))
    await waitFor(() => expect(screen.getByText('Line old')).toBeTruthy())
    expect(getActivity).toHaveBeenLastCalledWith({ limit: 100, offset: 100 })
  })
})
