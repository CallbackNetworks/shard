/**
 * What the card says after Test is pressed: the delivery log's own sentence for the
 * reason, never the error text the server caught.
 */
import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, it, expect, vi } from 'vitest'

vi.mock('../../hooks/useBreakpoint', () => ({ default: () => 'desktop' }))

const place = (id, name, type = 'webhook') => ({
  id, name, type, url: `https://${id}.example.invalid/hook`, events: ['task.done'], sources: [],
  active: true, project_id: null, created_at: '2026-08-06T00:00:00Z',
})
const PLACES = [place('ok', 'Arrives'), place('lost', 'Unreachable'), place('body', 'Refuses'), place('mail', 'Ops mail', 'email'), place('old', 'Older server'), place('wait', 'Slow one'), place('fail', 'Broken request')]
const ANSWERS = {
  ok: { success: true, status_code: 204 },
  lost: { success: false, status_code: null, error: '[Errno -2] Name or service not known', why: 'lost' },
  body: { success: false, status_code: 400, error: 'HTTP 400', why: 'body', said: 'invalid_payload' },
  mail: { success: true, recipients: ['ops@example.invalid'] },
  old: { success: false, error: 'Traceback (most recent call last)' },
}

vi.mock('@tanstack/react-query', () => ({
  useQuery: ({ queryKey }) => ({ data: queryKey[0] === 'integrations' ? PLACES : [], isLoading: false }),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}))

vi.mock('../../hooks/useCrudMutations', () => ({
  useInvalidatingMutation: ({ onSuccess, onError }) => ({
    mutate: (id) => {
      if (id === 'fail') return onError?.(new Error('Network Error'), id)
      if (ANSWERS[id]) onSuccess?.(ANSWERS[id], id)
    },
    isPending: false,
  }),
}))

vi.mock('../../api/client', () => ({
  getIntegrations: vi.fn(), createIntegration: vi.fn(), updateIntegration: vi.fn(), deleteIntegration: vi.fn(),
  testIntegration: vi.fn(), getIntegrationTemplates: vi.fn(), getIntegrationTemplate: vi.fn(),
  getIntegrationEvents: vi.fn(), getIntegrationSources: vi.fn(),
}))

vi.mock('../../components/integrations/Arrives', () => ({ default: () => null }))
vi.mock('../../context/ToastContext', () => ({ globalAddToast: vi.fn(), useToast: () => null }))

const { default: Integrations } = await import('../Integrations')

const pressTest = (name) => {
  render(<Integrations />)
  const card = screen.getByText(name).closest('.kt-card')
  fireEvent.click(within(card).getByRole('button', { name: 'Test' }))
  return within(card).getByRole('status').textContent
}

describe('the answer to a test', () => {
  it('says a test arrived', () => {
    expect(pressTest('Arrives')).toBe('Test delivered.')
  })

  it('says a test mail was sent, with no code to show', () => {
    expect(pressTest('Ops mail')).toBe('Test mail sent.')
  })

  it('gives the reason in the log\'s words and keeps the error text off the page', () => {
    const said = pressTest('Unreachable')
    expect(said).toBe('Test not delivered. Could not connect.')
    expect(said).not.toMatch(/Errno/)
  })

  it('quotes what the target answered', () => {
    expect(pressTest('Refuses')).toBe('Test not delivered. The target could not parse the content; response: “invalid_payload”.')
  })

  it('still shows no error text when no reason came with the answer', () => {
    expect(pressTest('Older server')).toBe('Test not delivered.')
  })

  it('answers on the card that was tested and no other', () => {
    render(<Integrations />)
    const card = (name) => screen.getByText(name).closest('.kt-card')
    fireEvent.click(within(card('Unreachable')).getByRole('button', { name: 'Test' }))
    expect(within(card('Arrives')).getByRole('status')).toBeEmptyDOMElement()
  })

  it('says a test is out until its answer lands, and cannot be pressed twice', () => {
    render(<Integrations />)
    const card = screen.getByText('Slow one').closest('.kt-card')
    // The line is there before anything is pressed, so the answer is announced when it comes.
    expect(within(card).getByRole('status')).toBeEmptyDOMElement()
    fireEvent.click(within(card).getByRole('button', { name: 'Test' }))
    expect(within(card).getByRole('status')).toHaveTextContent('Testing...')
    expect(within(card).getByRole('button', { name: 'Test' })).toBeDisabled()
  })

  it('takes the line away when the request itself fails', () => {
    render(<Integrations />)
    const card = screen.getByText('Broken request').closest('.kt-card')
    fireEvent.click(within(card).getByRole('button', { name: 'Test' }))
    expect(within(card).getByRole('status')).toBeEmptyDOMElement()
    expect(within(card).getByRole('button', { name: 'Test' })).toBeEnabled()
  })
})
