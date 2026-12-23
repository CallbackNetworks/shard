import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Goals from '../Goals'
import { deleteGoal, getGoalWork, getGoals, getProjects, saveGoal } from '../../api/client'

vi.mock('../../api/client', async (original) => ({
  ...(await original()), getGoals: vi.fn(), getProjects: vi.fn(), saveGoal: vi.fn(), deleteGoal: vi.fn(), getGoalWork: vi.fn(),
  search: vi.fn(async () => ({ tasks: [], projects: [] })), getNodeTypes: vi.fn(async () => []),
}))

const DAY = 864e5
const at = days => new Date(Date.now() + days * DAY).toISOString()
const goal = (id, title, state, outlook = {}, extra = {}) => ({
  id, title, status: 'active', target_date: at(30), created_at: at(-70), updated_at: at(-1), total_tasks: 10, done_tasks: 4, projects: [],
  outlook: {
    state, started: at(-70), left: 6, recent: 4, weeks: 4, rough: true, past_date: false, move_to: null, closed_at: null,
    lands_at: null, lands_from: null, lands_to: null, climb: [{ t: at(-70), done: 0 }, { t: at(0), done: 4 }], ...outlook,
  },
  ...extra,
})
const forecast = days => ({ lands_at: at(days), lands_from: at(days - 6), lands_to: at(days + 8) })
const some = () => [
  goal('course', 'Cut the cost', 'course', forecast(12)),
  goal('late', 'Ship the gateway', 'late', { ...forecast(20), recent: 8, left: 7, rough: false, past_date: true, move_to: '2027-02-05T00:00:00Z' }, { target_date: at(-12) }),
  goal('still', 'Launch the beta', 'still', { recent: 0 }),
  goal('empty', 'Raise the rating', 'empty', { left: 0, recent: 0, climb: [] }, { total_tasks: 0, done_tasks: 0, target_date: null }),
  goal('won', 'Open the API', 'reached', { closed_at: at(-20), left: 0 }, { status: 'completed', done_tasks: 10 }),
]

const Where = () => <output data-testid="where">{useLocation().search}</output>
function open(path = '/goals') {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><Goals /><Where /></MemoryRouter>
    </QueryClientProvider>,
  )
}
const order = () => screen.getByRole('region', { name: 'Open goals' })
let now = []

beforeEach(() => {
  document.documentElement.setAttribute('data-motion', 'reduced')
  getProjects.mockResolvedValue([{ id: 'p1', name: 'Relay', status: 'active', total_tasks: 9, tasks: [] }])
  getGoals.mockReset()
  // One list for the whole test: a second call would be made a moment later, and every
  // date in it would have moved by that moment.
  now = some()
  getGoals.mockResolvedValue(now)
  saveGoal.mockReset()
  saveGoal.mockResolvedValue({ id: 'late' })
  deleteGoal.mockReset()
  getGoalWork.mockResolvedValue([{ id: 'p1', title: 'Relay', type: 'project' }])
})

describe('the headlines', () => {
  it('opens on the goal that most needs a look, with what its forecast is made of', async () => {
    open()
    expect(await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })).toBeInTheDocument()
    expect(screen.getAllByText('Past its date').length).toBeGreaterThan(0)
    expect(screen.getByText('8 finished in the last four weeks, 7 left.')).toBeInTheDocument()
    expect(screen.getByText('4 of 10 done')).toBeInTheDocument()
  })

  it('lists open goals under what they need, the closed one left out', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })
    const rows = within(order()).getAllByRole('button').map(b => b.textContent)
    expect(rows.slice(1)).toEqual(['Ship the gateway12 days late', 'Launch the betaStanding still', 'Cut the cost', 'Raise the ratingNothing in it'])
    expect(within(order()).getByText('Needs a look')).toBeInTheDocument()
    expect(within(order()).queryByText('Open the API')).toBeNull()
  })

  it('offers each goal what fits its state', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })
    expect(screen.getByRole('link', { name: 'See what is left' })).toHaveAttribute('href', '/n/late')
    expect(screen.getByRole('button', { name: 'Move the date to Feb 5' })).toBeInTheDocument()
    fireEvent.click(within(order()).getByText('Raise the rating'))
    expect(await screen.findByRole('heading', { level: 1, name: 'Raise the rating' })).toBeInTheDocument()
    expect(screen.getByText('Nothing is attached to it yet, so there is nothing to measure.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Attach work' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Move the date/ })).toBeNull()
  })

  it('says a rough guess is rough, as a range and not a day', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })
    fireEvent.click(within(order()).getByText('Cut the cost'))
    expect(await screen.findByText('Only 4 finished in the last four weeks, 6 left, so this is a rough guess.')).toBeInTheDocument()
  })
})

describe('acting on a goal', () => {
  it('moves the date to the one offered, and can take it back', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Move the date to Feb 5' }))
    await waitFor(() => expect(saveGoal).toHaveBeenCalledWith({ id: 'late', target_date: '2027-02-05T00:00:00.000Z' }))
    const said = (await screen.findByText('Ship the gateway is now due Feb 5.')).closest('[role="status"]')
    const was = now[1].target_date
    fireEvent.click(within(said).getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(saveGoal).toHaveBeenLastCalledWith({ id: 'late', target_date: new Date(Date.parse(was)).toISOString(), status: 'active' }))
  })

  it('drops a goal by closing it, not by deleting it', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Drop it' }))
    await waitFor(() => expect(saveGoal).toHaveBeenCalledWith({ id: 'late', status: 'cancelled' }))
    expect(deleteGoal).not.toHaveBeenCalled()
    expect(await screen.findByText('Dropped Ship the gateway.')).toBeInTheDocument()
  })
})

describe('while something is being saved', () => {
  it('says so at once and takes no second press', async () => {
    let finish
    saveGoal.mockImplementation(() => new Promise(resolve => { finish = () => resolve({ id: 'late' }) }))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Drop it' }))
    expect(await screen.findByText('Saving…')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Drop it' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Move the date to Feb 5' })).toBeDisabled()
    finish()
    expect(await screen.findByText('Dropped Ship the gateway.')).toBeInTheDocument()
    expect(saveGoal).toHaveBeenCalledTimes(1)
  })

  it('lets nothing in the sheet be changed or saved until its attached work is known', async () => {
    let arrive
    getGoalWork.mockImplementation(() => new Promise(resolve => { arrive = () => resolve([{ id: 'p1', title: 'Relay', type: 'project' }]) }))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    expect(within(sheet).getByText('Loading…')).toBeInTheDocument()
    // Saying "nothing yet" here would be a lie, and saving on it would detach everything.
    expect(within(sheet).queryByText(/Nothing yet/)).toBeNull()
    expect(within(sheet).queryByRole('button', { name: 'Attach projects or tasks' })).toBeNull()
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeDisabled()
    arrive()
    expect(await within(sheet).findByText('Relay')).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Save' })).toBeEnabled()
  })
})

describe('when something does not go through', () => {
  it('says so when an action failed, instead of saying nothing', async () => {
    saveGoal.mockRejectedValue(new Error('down'))
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Drop it' }))
    expect(await screen.findByText('That did not go through. Ship the gateway is unchanged.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    // The button was disabled while it tried, which drops focus: it comes back to it.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Drop it' })).toHaveFocus())
  })

  it('keeps the way back on screen when undoing failed, and says what is still true', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Drop it' }))
    const bar = (await screen.findByText('Dropped Ship the gateway.')).closest('[role="status"]')
    saveGoal.mockRejectedValueOnce(new Error('down'))
    fireEvent.click(within(bar).getByRole('button', { name: 'Undo' }))
    expect(await screen.findByText("Couldn't undo. Ship the gateway is still dropped.")).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: 'Try again' })).toHaveFocus())
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    await waitFor(() => expect(saveGoal).toHaveBeenLastCalledWith(expect.objectContaining({ id: 'late', status: 'active' })))
    await waitFor(() => expect(screen.queryByText(/Couldn't undo/)).toBeNull())
  })
})

describe('the sheet', () => {
  it('opens on a goal with the work it keeps score from', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    expect(within(sheet).getByRole('textbox', { name: 'What should be true' })).toHaveValue('Ship the gateway')
    expect(await within(sheet).findByText('Relay')).toBeInTheDocument()
    expect(sheet).toHaveAttribute('aria-modal', 'true')
  })

  it('will not save a goal with nothing in its sentence', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })
    fireEvent.click(within(order()).getByRole('button', { name: 'New goal' }))
    const sheet = await screen.findByRole('dialog', { name: 'New goal' })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create goal' }))
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Say what should be true.')
    expect(saveGoal).not.toHaveBeenCalled()
  })

  it('saves the sentence, the date and what was attached or removed in one go', async () => {
    saveGoal.mockResolvedValue({ id: 'new' })
    open()
    await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })
    fireEvent.click(within(order()).getByRole('button', { name: 'New goal' }))
    const sheet = await screen.findByRole('dialog', { name: 'New goal' })
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'What should be true' }), { target: { value: 'Answer support in an hour' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Attach projects or tasks' }))
    // Going to attach must not lose what was typed.
    expect(within(sheet).getByRole('textbox', { name: 'What should be true' })).toHaveValue('Answer support in an hour')
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Attach Relay' }))
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create goal' }))
    await waitFor(() => expect(saveGoal).toHaveBeenCalledWith({
      id: undefined, title: 'Answer support in an hour', status: undefined, target_date: null, attach: ['p1'], detach: [],
    }))
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  })

  it('keeps a changed sheet open when the page behind is pressed, and says why', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'What should be true' }), { target: { value: 'Something else' } })
    fireEvent.click(sheet.previousSibling)
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Not saved yet.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('puts the keyboard on Save when the page behind is pressed with a change', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'What should be true' }), { target: { value: 'Something else' } })
    fireEvent.click(sheet.previousSibling)
    expect(within(sheet).getByRole('button', { name: 'Save' })).toHaveFocus()
  })

  it('warns on the first Escape with a change and leaves on the second', async () => {
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'What should be true' }), { target: { value: 'Something else' } })
    // From the document, not from inside the sheet: focus may be nowhere at all.
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Not saved yet.')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    fireEvent.keyDown(document.body, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(saveGoal).not.toHaveBeenCalled()
  })

  it('closes the search on Escape before it closes anything else', async () => {
    open()
    await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })
    fireEvent.click(within(order()).getByRole('button', { name: 'New goal' }))
    const sheet = await screen.findByRole('dialog', { name: 'New goal' })
    fireEvent.change(within(sheet).getByRole('textbox', { name: 'What should be true' }), { target: { value: 'Draft goal' } })
    fireEvent.click(within(sheet).getByRole('button', { name: 'Attach projects or tasks' }))
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(within(sheet).queryByRole('searchbox')).toBeNull()
    expect(within(sheet).getByRole('textbox', { name: 'What should be true' })).toHaveValue('Draft goal')
  })

  it('says a goal was deleted', async () => {
    deleteGoal.mockResolvedValue({})
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    fireEvent.click(within(sheet).getByRole('button', { name: /Delete it/ }))
    getGoals.mockResolvedValue(now.filter(g => g.id !== 'late'))
    getGoalWork.mockClear()
    fireEvent.click(within(sheet).getByRole('button', { name: /Really delete it/ }))
    expect(await screen.findByText('Deleted Ship the gateway.')).toBeInTheDocument()
    // Nothing asks about the goal that is gone, and the keyboard lands on one that is left.
    expect(getGoalWork).not.toHaveBeenCalled()
    await waitFor(() => expect(within(order()).getByText('Launch the beta').closest('button')).toHaveFocus())
    expect(within(order()).queryByText('Ship the gateway')).toBeNull()
  })

  it('asks twice before deleting', async () => {
    deleteGoal.mockResolvedValue({})
    open()
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    fireEvent.click(within(sheet).getByRole('button', { name: /Delete it/ }))
    expect(deleteGoal).not.toHaveBeenCalled()
    fireEvent.click(within(sheet).getByRole('button', { name: /Really delete it/ }))
    await waitFor(() => expect(deleteGoal).toHaveBeenCalledWith('late'))
  })
})

describe('the other angles', () => {
  it('counts on the landing view only what it draws, and keeps the angle in the address', async () => {
    open('/goals?view=landing')
    expect(await screen.findByRole('heading', { level: 1, name: '1 will miss its date, 1 has stopped' })).toBeInTheDocument()
    const row = screen.getByRole('button', { name: /^Ship the gateway\. 4 of 10 done\. Lands around/ })
    expect(row).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Raise the rating\./ })).toBeNull()
    fireEvent.focus(row)
    expect(screen.getByText(/^Lands around .* 8 finished in the last four weeks, 7 left\.$/)).toBeInTheDocument()
    fireEvent.click(row)
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent(''))
    expect(await screen.findByRole('heading', { level: 1, name: 'Ship the gateway' })).toBeInTheDocument()
    // The row that was pressed is gone with its view: focus follows the goal to its new row.
    await waitFor(() => expect(within(order()).getByText('Ship the gateway').closest('button')).toHaveFocus())
  })

  it('lists every goal, closed ones with how they ended', async () => {
    open('/goals?view=all')
    const list = await screen.findByRole('region', { name: 'All goals' })
    expect(within(list).getByRole('heading', { name: /Reached/ })).toHaveTextContent('Reached 1')
    expect(within(list).getByRole('button', { name: /Open the API/ })).toHaveTextContent('Reopen it')
    fireEvent.click(within(list).getByRole('button', { name: /Open the API/ }))
    const sheet = await screen.findByRole('dialog', { name: 'Edit goal' })
    await within(sheet).findByText('Relay')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Reopen it' }))
    await waitFor(() => expect(saveGoal).toHaveBeenCalledWith(expect.objectContaining({ id: 'won', status: 'active' })))
  })

  it('asks a question when there is no open goal', async () => {
    getGoals.mockResolvedValue([some()[4]])
    open()
    expect(await screen.findByRole('heading', { level: 1, name: /^What do you want to be true by (spring|summer|autumn|winter)\?$/ })).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'New goal' }))
    expect(await screen.findByRole('dialog', { name: 'New goal' })).toBeInTheDocument()
  })

  it('says so when the goals did not load', async () => {
    getGoals.mockRejectedValue(new Error('down'))
    open()
    expect(await screen.findByRole('heading', { level: 1, name: 'The goals did not load.' })).toBeInTheDocument()
  })
})
