import { render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import Arrives from '../Arrives'
import { getDeliverySummary } from '../../../api/client'

vi.mock('../../../api/client', async (original) => ({ ...(await original()), getDeliverySummary: vi.fn() }))

const NOW = Date.now(), HOUR = 36e5
const iso = h => new Date(NOW - h * HOUR).toISOString()
let n = 0
const sent = (h, state = 'ok', why = null, event = 'task.done') => ({ id: `d${++n}`, event, at: iso(h), state, why, tries: state === 'ok' ? 1 : 5, delivered_at: state === 'ok' ? iso(h) : null })
const oks = (from, to, step = 6) => Array.from({ length: Math.floor((from - to) / step) + 1 }, (_, i) => sent(from - i * step))
const place = (id, rows, more = {}) => ({ id, name: id, kind: 'web', host: `${id}.example.com`, events: ['task.done'], since: null, code: null, said: null, sent: rows, ...more })
const summary = places => ({ days: 14, now: new Date(NOW).toISOString(), places })

function under(id, props = {}) {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter><Arrives integrationId={id} name="Build bot" {...props} /></MemoryRouter>
    </QueryClientProvider>,
  )
}
const link = () => screen.findByRole('link')

beforeEach(() => { getDeliverySummary.mockReset() })

describe('the line under an integration', () => {
  it('says a place is fine, how much it took, and leads to its deliveries', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', oks(200, 2))]))
    const { container } = under('a')
    expect(await link()).toHaveAttribute('href', '/webhook-logs?view=log&to=a')
    expect(container).toHaveTextContent('Delivering normally34 notifications in two weeks, all delivered')
    expect(screen.getByRole('link')).toHaveAccessibleName(/^View delivery log ?– Build bot$/)
  })

  it('says since when a place cannot be reached, why, and how much was lost', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', [...oks(200, 60), sent(50, 'gave', 'gone'), sent(30, 'gave', 'gone'), sent(4, 'gave', 'gone')])]))
    const { container } = under('a')
    expect(await link()).toHaveAttribute('href', '/webhook-logs?view=log&to=a&only=missed')
    expect(screen.getByRole('link')).toHaveTextContent(/^3 not delivered/)
    expect(container).toHaveTextContent(/^Failing since .+URL not found3 not delivered/)
  })

  it('does not count one lost notification twice', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', [...oks(200, 10), sent(2, 'again', 'lost')])]))
    const { container } = under('a')
    expect(await link()).toHaveTextContent(/^View it/)
    expect(container).toHaveTextContent(/^Latest notification not delivered ?Could not connect ?View it/)
  })

  it('says a failure that is over is over', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', [...oks(200, 100), sent(90, 'gave', 'down'), ...oks(80, 2)])]))
    const { container } = under('a')
    expect(await link()).toHaveTextContent(/^View it/)
    expect(container).toHaveTextContent(/^1 not delivered .+, delivering since/)
  })

  it('says only that nothing matched when nothing was sent', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', [])]))
    const { container } = under('a')
    expect(await screen.findByText('No matching events in the last two weeks')).toBeInTheDocument()
    expect(screen.queryByRole('link')).toBeNull()
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })

  it('leaves a test out of how the place stands, and still leads to it', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', [], { tests: 1 })]))
    const { container } = under('a')
    expect(await link()).toHaveAttribute('href', '/webhook-logs?view=log&to=a')
    expect(container).toHaveTextContent(/^No matching events in the last two weeks ?View delivery log/)
  })

  it('says nothing of a place switched off but still leads to what it sent', async () => {
    getDeliverySummary.mockResolvedValue(summary([place('a', oks(200, 150), { kind: 'off' }), place('b', [], { kind: 'off' })]))
    // Both under one answer: once the first has its link, the second has had its say too.
    const { container } = render(
      <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
        <MemoryRouter>
          <div data-testid="a"><Arrives integrationId="a" name="Build bot" active={false} /></div>
          <div data-testid="b"><Arrives integrationId="b" name="Old hook" active={false} /></div>
        </MemoryRouter>
      </QueryClientProvider>,
    )
    expect(await link()).toHaveTextContent(/^View delivery log/)
    expect(screen.getByTestId('a').textContent).toBe('View delivery log – Build bot')
    expect(screen.getByTestId('b')).toBeEmptyDOMElement()
    expect(container.querySelectorAll('a')).toHaveLength(1)
  })

  it('says a kind of event is taken again as something past', async () => {
    const rows = [...oks(200, 120), sent(100, 'gave', 'body', 'task.failed'), sent(80, 'gave', 'body', 'task.failed'), sent(70, 'gave', 'body', 'task.failed'), sent(60, 'gave', 'body', 'task.failed'), ...oks(50, 2)]
    rows.find(x => x.at === iso(100)).delivered_at = iso(1)
    rows.find(x => x.at === iso(100)).state = 'ok'
    getDeliverySummary.mockResolvedValue(summary([place('a', rows)]))
    const { container } = under('a')
    await link()
    expect(container).toHaveTextContent(/^Accepts “Task failed” again ?The target could not parse the content then/)
  })

  it('holds its row while the answer is on its way', () => {
    getDeliverySummary.mockReturnValue(new Promise(() => {}))
    expect(under('a').container.querySelector('p')).toHaveAttribute('aria-hidden', 'true')
    expect(under('b', { active: false }).container).toBeEmptyDOMElement()
  })

  it('still leads to the log when no answer comes', async () => {
    getDeliverySummary.mockRejectedValue(new Error('down'))
    const { container } = under('a')
    expect(await link()).toHaveAttribute('href', '/webhook-logs?view=log&to=a')
    expect(container).toHaveTextContent('The delivery status could not be loadedView delivery log')
  })
})
