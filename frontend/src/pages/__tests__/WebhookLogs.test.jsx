import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import WebhookLogs from '../WebhookLogs'
import { bulkRetryDeliveries, getAllDeliveries, getDeliverySummary, purgeDeliveries, retryDelivery } from '../../api/client'

vi.mock('../../api/client', async (original) => ({
  ...(await original()), getDeliverySummary: vi.fn(), getAllDeliveries: vi.fn(), retryDelivery: vi.fn(), bulkRetryDeliveries: vi.fn(), purgeDeliveries: vi.fn(),
}))

const NOW = Date.now(), HOUR = 36e5
const iso = h => new Date(NOW - h * HOUR).toISOString()
let n = 0
const sent = (h, state = 'ok', why = null, event = 'task.done') => ({ id: `d${++n}`, event, at: iso(h), state, why, tries: state === 'ok' ? 1 : 5, delivered_at: state === 'ok' ? iso(h) : null })
const oks = (from, to, step = 6) => Array.from({ length: Math.floor((from - to) / step) + 1 }, (_, i) => sent(from - i * step))
const place = (id, name, rows, more = {}) => ({ id, name, kind: 'web', host: `${id}.example.com`, events: ['task.done'], since: null, code: null, said: null, sent: rows, ...more })
const summary = places => ({ days: 14, now: new Date(NOW).toISOString(), places })

const broken = () => place('build', 'Build bot', [...oks(200, 60), sent(50, 'gave', 'key'), sent(30, 'gave', 'key'), sent(4, 'again', 'key')], { code: 401, said: 'token expired' })
const fine = () => place('wall', 'Wall display', oks(200, 2))
const holes = () => place('slack', 'Slack', [...oks(200, 140), sent(130, 'gave', 'down'), ...oks(124, 100), sent(90, 'gave', 'down'), ...oks(80, 2)])

const Address = () => <output data-testid="where">{useLocation().search}</output>
function open(path = '/webhook-logs') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><WebhookLogs /><Address /></MemoryRouter>
    </QueryClientProvider>,
  )
}
// A short name is kept on one line with a space that does not break; read it as a space.
const said = want => got => { const text = got.replace(/\s/g, ' '); return want instanceof RegExp ? want.test(text) : text === want }
const headline = name => screen.findByRole('heading', { level: 1, name: said(name) })
const where = () => screen.getByTestId('where').textContent
const press = name => fireEvent.click(screen.getByRole('button', { name }))

beforeEach(() => {
  window.innerWidth = 1440
  getDeliverySummary.mockReset().mockResolvedValue(summary([fine(), broken(), holes()]))
  getAllDeliveries.mockReset().mockResolvedValue([])
  retryDelivery.mockReset()
  bulkRetryDeliveries.mockReset()
  purgeDeliveries.mockReset().mockResolvedValue({})
})

describe('does it arrive', () => {
  it('leads with the one place that cannot be reached, why, and what to do', async () => {
    open()
    await headline(/Build bot: not delivered since/)
    expect(screen.getByRole('heading', { level: 1 }).closest('section')).toHaveTextContent(/^Not delivered/)
    expect(screen.getByText('Authentication rejected; response: “token expired”.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Update authentication' })).toHaveAttribute('href', '/integrations')
  })

  it('says all is well when it is, and names a place that had failures', async () => {
    getDeliverySummary.mockResolvedValue(summary([fine()]))
    const { unmount } = open()
    await headline(/Wall display: delivering normally/)
    unmount()
    getDeliverySummary.mockResolvedValue(summary([fine(), holes()]))
    open()
    await headline('All healthy now; Slack had failures')
  })

  it('has something to say with no integrations, and when nothing was sent', async () => {
    getDeliverySummary.mockResolvedValue(summary([]))
    const { unmount } = open()
    await headline('No integrations configured')
    expect(screen.getByRole('link', { name: 'Add integration' })).toBeInTheDocument()
    unmount()
    getDeliverySummary.mockResolvedValue(summary([place('a', 'A', [])]))
    open()
    await headline('No notifications in the last two weeks')
  })

  it('says so when the answer cannot be had, and asks again', async () => {
    getDeliverySummary.mockRejectedValue(new Error('down'))
    open()
    await headline('The delivery status could not be loaded')
    getDeliverySummary.mockResolvedValue(summary([fine()]))
    press('Try again')
    await headline(/Wall display/)
  })

  it('picks a place out by its address, and lets go of it on Escape', async () => {
    open('/webhook-logs?at=slack')
    await headline('Slack: occasional failures')
    fireEvent.keyDown(document, { key: 'Escape' })
    await headline(/Build bot/)
    expect(where()).toBe('')
  })

  it('asks before sending again, and reports a re-send that stopped', async () => {
    bulkRetryDeliveries.mockResolvedValue({ retried: 2, succeeded: 1, failed: 1, stopped: true, remaining: 1, why: 'down' })
    open('/webhook-logs?at=slack')
    await headline('Slack: occasional failures')
    press('Resend undelivered')
    expect(screen.getByText('Sent with the original content, oldest first. Stops at the first failure.', { selector: 'span' })).toBeInTheDocument()
    expect(bulkRetryDeliveries).not.toHaveBeenCalled()
    press('Cancel')
    press('Resend undelivered')
    press('Confirm resend')
    await headline('Slack: only partly resent')
    expect(bulkRetryDeliveries).toHaveBeenCalledWith('slack')
    expect(screen.getByRole('button', { name: 'Continue resending' })).toBeInTheDocument()
  })

  it('sends the oldest one again to a place that is down, and says it still fails', async () => {
    retryDelivery.mockResolvedValue({ status: 'failed' })
    open()
    await headline(/Build bot/)
    const oldest = (await getDeliverySummary.mock.results[0].value).places[1].sent.find(x => x.state !== 'ok').id
    press('Resend the oldest')
    await screen.findByText('Retried; still not delivered.', { selector: 'span' })
    expect(retryDelivery).toHaveBeenCalledWith(oldest)
  })
})

describe('what was sent', () => {
  const row = (id, more = {}) => ({
    id, integration_id: 'build', event: 'task.done', status: 'dead', state: 'gave', why: 'key', attempt: 5, status_code: 401, response_body: '{"error":"token expired"}',
    error: null, request_url: 'https://ci.example.com/hook', payload: { task: { id: 't1', title: 'Write release notes' }, project: { id: 'p1', name: 'Site' } }, created_at: iso(3), ...more,
  })

  it('opens the list of what did not arrive from the words, with the address to match', async () => {
    getAllDeliveries.mockResolvedValue([row('r1')])
    open()
    await headline(/Build bot/)
    press('View undelivered')
    await headline('Build bot: 3 not delivered')
    expect(where()).toBe('?view=log&only=missed&to=build')
    await waitFor(() => expect(getAllDeliveries).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'failed,dead,pending', integration_id: 'build', limit: 50, offset: 0 })))
    expect(await screen.findByText('Write release notes')).toBeInTheDocument()
  })

  it('keeps a test in the whole log and out of what did not arrive', async () => {
    getDeliverySummary.mockResolvedValue(summary([{ ...broken(), tests: 2 }]))
    getAllDeliveries.mockResolvedValue([row('r1'), row('t1', { event: 'test', payload: {} })])
    open('/webhook-logs?view=log&only=missed&to=build')
    await headline('Build bot: 3 not delivered')
    expect(await screen.findByText('Write release notes')).toBeInTheDocument()
    expect(screen.queryByText('Test notification')).toBeNull()
    press('All')
    // What the list shows is what its title counts: the notifications and the two tests.
    await headline(`Build bot: ${broken().sent.length + 2} notifications`)
    expect(await screen.findByText('Test notification')).toBeInTheDocument()
  })

  it('leads to the log when only tests were sent', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('wall', 'Wall display', [], { tests: 1 })]))
    getAllDeliveries.mockResolvedValue([row('t1', { integration_id: 'wall', event: 'test', payload: {} })])
    open()
    await headline('No notifications in the last two weeks')
    press('View delivery log')
    await headline('1 notification in two weeks')
    expect(await screen.findByText('Test notification')).toBeInTheDocument()
  })

  it('does not take a test sent again for the place failing', async () => {
    // Three were refused, then one sent again got through: the place is back.
    const back = place('slack', 'Slack', [...oks(200, 30), { ...sent(9), delivered_at: iso(0.1) }, sent(6, 'gave', 'down'), sent(3, 'gave', 'down'), sent(2, 'gave', 'down')], { tests: 1 })
    getDeliverySummary.mockResolvedValue(summary([back]))
    getAllDeliveries.mockResolvedValue([row('t1', { integration_id: 'slack', event: 'test', payload: {} })])
    retryDelivery.mockResolvedValue({ status: 'dead' })
    open()
    const before = (await screen.findByRole('heading', { level: 1, name: /Slack/ })).textContent
    press('Delivery log')
    fireEvent.click(await screen.findByRole('button', { name: /Test notification/ }))
    press('Resend')
    await waitFor(() => expect(retryDelivery).toHaveBeenCalledWith('t1'))
    await screen.findAllByText('Still not delivered.')
    press('Delivery status')
    expect((await screen.findByRole('heading', { level: 1 })).textContent).toBe(before)
  })

  it('opens a row to what came back and what went out, and sends it again', async () => {
    getAllDeliveries.mockResolvedValue([row('r1')])
    retryDelivery.mockResolvedValue({ status: 'success' })
    open('/webhook-logs?view=log')
    fireEvent.click(await screen.findByRole('button', { name: /Write release notes/ }))
    expect(screen.getByText('401 {"error":"token expired"}')).toBeInTheDocument()
    expect(screen.getByText('Target: https://ci.example.com/hook')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Open task' })).toHaveAttribute('href', '/projects/p1?focus=t1')
    press('Resend')
    await screen.findAllByText('Delivered.')
    expect(retryDelivery).toHaveBeenCalledWith('r1')
  })

  it('narrows by outcome and by place', async () => {
    open('/webhook-logs?view=log')
    await headline(/notifications in two weeks/)
    press('Awaiting retry')
    await headline('1 awaiting retry')
    expect(where()).toBe('?view=log&only=again')
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'wall' } })
    await waitFor(() => expect(where()).toBe('?view=log&only=again&to=wall'))
    await headline('Nothing awaiting retry')
  })

  it('loads earlier rows a page at a time, for as long as there are more', async () => {
    getAllDeliveries.mockImplementation(({ offset }) => Promise.resolve(offset === 0 ? Array.from({ length: 50 }, (_, i) => row(`a${i}`)) : [row('b1', { payload: { task: { id: 't9', title: 'The last one' } } })]))
    open('/webhook-logs?view=log')
    fireEvent.click(await screen.findByRole('button', { name: 'Load earlier' }))
    expect(await screen.findByText('The last one')).toBeInTheDocument()
    expect(getAllDeliveries).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 50 }))
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Load earlier' })).not.toBeInTheDocument())
  })

  it('asks before deleting the old ones', async () => {
    open('/webhook-logs?view=log')
    await headline(/notifications in two weeks/)
    press('Delete logs older than 30 days')
    expect(purgeDeliveries).not.toHaveBeenCalled()
    press('Confirm delete')
    await screen.findAllByText('Deleted.')
    expect(purgeDeliveries).toHaveBeenCalledWith(30)
  })
})

describe('narrow', () => {
  it('puts each place in a list, and the answer under the name that is pressed', async () => {
    window.innerWidth = 390
    open()
    await headline(/Build bot/)
    const slack = screen.getByRole('button', { name: /^Slack/ })
    expect(slack).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(slack)
    expect(await screen.findByRole('heading', { level: 2, name: said('Slack: occasional failures') })).toBeInTheDocument()
    expect(within(slack.parentElement).getByRole('button', { name: 'Resend undelivered' })).toBeInTheDocument()
    // the words above stay with the place that is down
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/Build bot/)
  })
})
