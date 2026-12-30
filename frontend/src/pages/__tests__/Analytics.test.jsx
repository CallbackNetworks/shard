import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Analytics from '../Analytics'
import { getWorkHistory } from '../../api/client'

vi.mock('../../api/client', async (original) => ({ ...(await original()), getWorkHistory: vi.fn() }))
const focus = vi.hoisted(() => ({ target: null }))
vi.mock('../../context/IdentityFocusContext', () => ({ useIdentityFocus: () => ({ focusTarget: focus.target }) }))

const NOW = '2026-12-24T08:00:00Z'
const ago = days => new Date(Date.parse(NOW) - days * 864e5).toISOString()
const weeks = (n, last = {}) => Array.from({ length: n }, (_, i) => ({ to: ago((n - 1 - i) * 7), came_in: 2, finished: 1, failed: 0, open: 10 + i, ...(i === n - 1 ? last : {}) }))
const project = (id, name, extra = {}) => ({ id, name, open: 3, finished: 4, past_month: 1, inside: [], recent: { came_in: 2, finished: 1, failed: 0 }, ...extra })
const report = (parts = {}) => ({
  from: ago(182), now: NOW, project: null, left_out: 0,
  pile: { state: 'up', tasks: 90, open: 35, finished: 55, failed: 0, net: 4, recent: { came_in: 8, finished: 4, failed: 0 }, recent_from: ago(27.3), from: ago(182), open_before: 9, first: null, weeks: weeks(26), ...parts.pile },
  time: {
    state: 'stale', tasks: 90, finished: 55, open: 35, past_month: 20, oldest_open: 170, far: 182, share: 0.6, half: 12, share_month: 0.55, later: 0.1,
    curve: [{ age: 0, share: 0, open_past: 35 }, { age: 7, share: 0.4, open_past: 30 }, { age: 30, share: 0.55, open_past: 20 }, { age: 182, share: 0.6, open_past: 0 }],
    waiting: [2, 40, 200], ...parts.time,
  },
  guess: {
    state: 'over', own: 6, fallback: false, tasks: 6, said: 600, took: 870, worst: { group: 'long', tasks: 3, percent: 65, least: 240, most: 480 }, other: { group: 'short', tasks: 3, percent: 4, least: 30, most: 120 },
    plan: [{ said: 60, plan: 60, group: 'short' }, { said: 240, plan: 395, group: 'long' }],
    rows: [{ id: 't1', title: 'Fix the race', project_id: 'p1', project_name: 'Relay', said: 240, took: 410 }, { id: 't2', title: '=SUM(A1)', project_id: 'p2', project_name: 'Site', said: 60, took: 62 }],
    ...parts.guess,
  },
  projects: [project('p1', 'Relay'), project('p2', 'Site')],
  ...parts.top,
})

const Where = () => {
  const go = useNavigate()
  return <><output data-testid="where">{useLocation().search}</output><button type="button" onClick={() => go(-1)}>back</button></>
}
function open(path = '/analytics', props = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><Analytics {...props} /><Where /></MemoryRouter>
    </QueryClientProvider>,
  )
}
// A number is held to its unit by a space that does not break.
const plain = said => said.replaceAll('\u00a0', ' ')
const headline = name => screen.findByRole('heading', { level: 1, name: said => (name instanceof RegExp ? name.test(plain(said)) : plain(said) === name) })
const where = () => screen.getByTestId('where').textContent

beforeEach(() => {
  focus.target = null
  getWorkHistory.mockReset()
  getWorkHistory.mockResolvedValue(report())
})

describe('one question, one answer', () => {
  it('says the subtraction and counts the same tasks beside it', async () => {
    open()
    expect(await headline('4 more came in than you finished in four weeks')).toBeInTheDocument()
    expect(screen.getByText('Last 26 weeks')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See what is unfinished' })).toHaveAttribute('href', '/?tab=tasks&only=open')
  })
  it('says closed, not finished, once a failed task is part of the sum', async () => {
    getWorkHistory.mockResolvedValue(report({
      pile: { net: 2, failed: 2, recent: { came_in: 8, finished: 4, failed: 2 } },
      top: { projects: [project('p1', 'Relay', { recent: { came_in: 8, finished: 4, failed: 2 } })] },
    }))
    open()
    await headline('2 more came in than you closed in four weeks')
    const row = screen.getByRole('button', { name: /Relay/ })
    expect([...row.querySelectorAll('em')].map(e => e.lastChild.textContent)).toEqual(['8', '6', '3'])
  })
  it('names what has gone stale and links to exactly those', async () => {
    open('/analytics?view=time')
    await headline('Past a month, hardly anything gets finished')
    expect(screen.getByText(/about 1 in 10 is finished in the 5 months after/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'See the 20 open over a month' })).toHaveAttribute('href', '/?tab=tasks&only=month_old')
  })
  it('names the group whose estimates are off, and plans by it', async () => {
    open('/analytics?view=guess')
    await headline('Tasks of 4h and up take 65% longer than you say')
    expect(screen.getByText(/The 3 shorter ones take about as long as you say/)).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'What to plan for' })).toHaveTextContent('6h 35m')
    expect(screen.getByRole('link', { name: 'Fix the race' })).toHaveAttribute('href', expect.stringContaining('t1'))
  })
})

describe('when there is too little to go on', () => {
  it('tells a handful of tasks one by one instead of drawing them', async () => {
    getWorkHistory.mockResolvedValue(report({ time: { state: 'few', tasks: 2, finished: 1, past_month: 0, curve: undefined, each: [{ id: 'a', title: 'Pick a queue', status: 'done', age: 4, project_id: 'p1' }, { id: 'b', title: 'Size it', status: 'open', age: 60, project_id: 'p1' }] } }))
    open('/analytics?view=time')
    await headline('2 tasks are too few to say how long it takes')
    expect(screen.getByText('finished after 4 days')).toBeInTheDocument()
    expect(screen.getByText('open for 2 months')).toBeInTheDocument()
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.queryByRole('button', { name: /Download/ })).toBeNull()
  })
  it('draws nothing at all with no task', async () => {
    getWorkHistory.mockResolvedValue(report({ pile: { state: 'empty', tasks: 0, open: 0, finished: 0, open_before: 0, weeks: [] }, top: { projects: [] } }))
    const onNewTask = vi.fn()
    open('/analytics', { onNewTask })
    await headline('There is no task to count yet')
    expect(screen.queryByRole('slider')).toBeNull()
    expect(screen.queryByRole('region', { name: 'By project' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'New task' }))
    expect(onNewTask).toHaveBeenCalled()
  })
  it('does not call a pile that all failed good news', async () => {
    getWorkHistory.mockResolvedValue(report({ pile: { state: 'down', tasks: 5, open: 0, finished: 0, failed: 5, net: -5, recent: { came_in: 0, finished: 0, failed: 5 } } }))
    open()
    await headline('You closed 5 more than came in, in four weeks')
    expect(screen.getByText('All failed')).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: 'See what is unfinished' })).toBeNull()
  })
  it('says so when it had to look at everything instead of the project', async () => {
    getWorkHistory.mockResolvedValue(report({ guess: { fallback: true, own: 1 }, top: { project: { id: 'p1', name: 'Relay' } } }))
    open('/analytics?view=guess&project=p1')
    expect(await screen.findByText(/Relay has 1 finished task with both, too few to go by, so this is everything/)).toBeInTheDocument()
    expect(screen.getByText('Everything')).toBeInTheDocument()
  })
  it('offers to try again when the report does not load', async () => {
    getWorkHistory.mockRejectedValueOnce(new Error('down')).mockRejectedValueOnce(new Error('down'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Try again' }, { timeout: 4000 }))
    await headline('4 more came in than you finished in four weeks')
  })
})

describe('the project follows you', () => {
  it('opens the projects there was no room for, and puts them away again', async () => {
    const many = Array.from({ length: 9 }, (_, i) => project(`p${i}`, `Project ${i}`))
    getWorkHistory.mockResolvedValue(report({ top: { projects: many } }))
    open()
    const names = () => [...screen.getByRole('region', { name: 'By project' }).querySelectorAll('li b')].map(e => plain(e.textContent))
    const others = await screen.findByRole('button', { name: /other projects/ })
    const shown = names().length - 1
    expect(names().at(-1)).toBe(`${9 - shown} other projects`)
    fireEvent.click(others)
    expect(names()).toEqual([...many.map(p => p.name), 'Show fewer'])
    expect(document.activeElement).toHaveTextContent(many[shown].name)
    fireEvent.click(screen.getByRole('button', { name: 'Show fewer' }))
    expect(document.activeElement).toHaveTextContent(`${9 - shown} other projects`)
  })
  it('is in the address, carries to the next question, and Back lets go of it', async () => {
    open()
    await headline(/4 more/)
    getWorkHistory.mockImplementation(async ({ project: id }) => report({ top: { project: id ? { id: 'p1', name: 'Relay' } : null } }))
    fireEvent.click(screen.getByRole('button', { name: /Relay/ }))
    await waitFor(() => expect(where()).toBe('?project=p1'))
    expect(await screen.findByRole('link', { name: /^Relay ?, ?show everything$/ })).toBeInTheDocument()
    expect(getWorkHistory).toHaveBeenLastCalledWith({ project: 'p1', within: undefined })
    fireEvent.click(screen.getByRole('button', { name: 'How long it takes' }))
    await headline(/Past a month/)
    expect(where()).toBe('?view=time&project=p1')
    expect(screen.getByRole('link', { name: /open over a month/ })).toHaveAttribute('href', '/?tab=tasks&only=month_old&project=p1')
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    fireEvent.click(screen.getByRole('button', { name: 'back' }))
    expect(await screen.findByText('Everything')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })
  it('puts the keyboard at the headline once the way out of a project has done its work', async () => {
    let answer
    getWorkHistory.mockImplementation(({ project: id }) => (id ? Promise.resolve(report({ top: { project: { id: 'p1', name: 'Relay' } } })) : new Promise(done => { answer = () => done(report()) })))
    open('/analytics?project=p1')
    const out = await screen.findByRole('link', { name: /show everything$/ })
    expect(document.activeElement).toBe(document.body)
    out.focus()
    fireEvent.click(out)
    await waitFor(() => expect(where()).toBe(''))
    expect(document.querySelector('[aria-busy="true"]')).not.toBeNull()
    expect(document.activeElement).toBe(out)
    await act(async () => answer())
    expect(await screen.findByText('Everything')).toBeInTheDocument()
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }))
  })
  it('lets go of a project that is gone', async () => {
    getWorkHistory.mockImplementation(async ({ project: id }) => { if (id) throw Object.assign(new Error('gone'), { response: { status: 404 } }); return report() })
    open('/analytics?project=nope')
    await headline(/4 more/)
    expect(where()).toBe('')
  })
  it('asks only about what the focus reaches', async () => {
    focus.target = { id: 'f', name: 'Studio', project_ids: ['p1'] }
    open()
    await headline(/4 more/)
    expect(getWorkHistory).toHaveBeenLastCalledWith({ project: null, within: ['p1'] })
    expect(screen.getByText('Studio')).toBeInTheDocument()
  })
})

describe('reading the curve', () => {
  it('goes week by week with the arrows, and only the line under the headline changes', async () => {
    open()
    const title = await headline(/4 more/)
    const slider = screen.getByRole('slider', { name: 'Unfinished tasks, week by week' })
    expect(slider).toHaveAttribute('aria-valuetext', '35 unfinished now')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(slider).toHaveAttribute('aria-valuetext', 'The week to Dec 24: 2 came in, 1 finished, 35 left unfinished.')
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(slider).toHaveAttribute('aria-valuetext', 'The week to Dec 17: 2 came in, 1 finished, 34 left unfinished.')
    expect(screen.getByText('The week to Dec 17: 2 came in, 1 finished, 34 left unfinished.')).toBeInTheDocument()
    expect(title).toHaveTextContent('4 more came in')
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(slider).toHaveAttribute('aria-valuenow', '0')
    fireEvent.keyDown(slider, { key: 'Escape' })
    expect(slider).toHaveAttribute('aria-valuetext', '35 unfinished now')
  })
  it('reads the week whose dashes are pointed at, and lets go when the finger scrolls', async () => {
    open()
    await headline(/4 more/)
    const slider = screen.getByRole('slider')
    // The curve is 900 wide in here, 96 of it for the words beside it: 26 weeks over 804.
    slider.getBoundingClientRect = () => ({ left: 0, width: 900 })
    const point = week => fireEvent.pointerDown(slider, { clientX: (week + 0.2) * 804 / 26, pointerType: 'touch' })
    point(24)
    expect(slider).toHaveAttribute('aria-valuetext', expect.stringContaining('The week to Dec 17'))
    point(25)
    expect(slider).toHaveAttribute('aria-valuetext', expect.stringContaining('The week to Dec 24'))
    point(26)
    expect(slider).toHaveAttribute('aria-valuetext', '35 unfinished now')
    point(3)
    fireEvent.pointerCancel(slider, { pointerType: 'touch' })
    expect(slider).toHaveAttribute('aria-valuetext', '35 unfinished now')
  })
  it('says how many are finished by an age', async () => {
    open('/analytics?view=time')
    const slider = await screen.findByRole('slider', { name: 'Share of tasks finished, by age' })
    fireEvent.keyDown(slider, { key: 'Home' })
    expect(screen.getByText('By 7 days, 40% are finished. 30 open ones are older than that.')).toBeInTheDocument()
    act(() => { fireEvent.blur(slider) })
    expect(slider).toHaveAttribute('aria-valuetext', '60% finished within 6 months')
  })
})

describe('taking the numbers along', () => {
  it('writes the table behind the chart on screen', async () => {
    const made = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click() { made.push(this.download) })
    URL.createObjectURL = vi.fn(blob => { made.push(blob); return 'blob:x' })
    URL.revokeObjectURL = vi.fn()
    open('/analytics?view=guess')
    await headline(/65%/)
    fireEvent.click(screen.getByRole('button', { name: 'Download this chart as a table (CSV)' }))
    expect(made[1]).toBe('shard-guess-2026-12-24.csv')
    const text = await new Promise(done => { const r = new FileReader(); r.onload = () => done(r.result); r.readAsText(made[0]) })
    expect(text.trim().split('\r\n')).toEqual(['Task,Project,Estimate (minutes),Took (minutes)', 'Fix the race,Relay,240,410', "'=SUM(A1),Site,60,62"])
    expect(within(document.body).queryByText(/undefined/)).toBeNull()
  })
})
