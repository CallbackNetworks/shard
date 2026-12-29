import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import ShareChatWidget from '../ShareChatWidget'

class MockIntersectionObserver {
  observe() {}
  disconnect() {}
  unobserve() {}
}

function mockFetchStream(events) {
  const encoder = new TextEncoder()
  const chunks = events.map(e => encoder.encode(`data: ${JSON.stringify(e)}\n\n`))
  let i = 0
  global.fetch = vi.fn().mockResolvedValue({
    ok: true,
    body: {
      getReader: () => ({
        read: async () => (i < chunks.length ? { done: false, value: chunks[i++] } : { done: true, value: undefined }),
      }),
    },
  })
}

describe('ShareChatWidget', () => {
  beforeEach(() => {
    global.IntersectionObserver = MockIntersectionObserver
  })

  // The widget is a dock (ADR-0157): closed it is one launcher, and the conversation
  // is not on the page at all. A test rendering it open is testing the panel, so the
  // closed state needs its own — otherwise "the input exists" would keep passing for a
  // widget that had lost its way onto the screen.
  it('shows only a launcher until it is opened', () => {
    const onOpenChange = vi.fn()
    render(<ShareChatWidget token="tok123" open={false} onOpenChange={onOpenChange} />)

    expect(screen.queryByLabelText('Ask a question')).toBeNull()
    fireEvent.click(screen.getByLabelText('Ask a question about this page'))
    expect(onOpenChange).toHaveBeenCalledWith(true)
  })

  it('gives the keyboard back to what opened it when it closes', () => {
    // Opened from elsewhere on the page, as the bar of sections does.
    const other = document.body.appendChild(Object.assign(document.createElement('button'), { textContent: 'Ask in the bar' }))
    try {
      const { rerender } = render(<ShareChatWidget token="tok123" open={false} onOpenChange={() => {}} />)
      other.focus()
      rerender(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
      expect(document.activeElement).toBe(screen.getByLabelText('Ask a question'))
      rerender(<ShareChatWidget token="tok123" open={false} onOpenChange={() => {}} />)
      expect(document.activeElement).toBe(other)
      // With nothing to go back to, it is the word on the top line.
      other.blur()
      rerender(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
      other.remove()
      rerender(<ShareChatWidget token="tok123" open={false} onOpenChange={() => {}} />)
      expect(document.activeElement).toBe(screen.getByLabelText('Ask a question about this page'))
    } finally { other.remove() }
  })

  describe('Escape', () => {
    // Whatever else on the page listens for it, as a chart being read does.
    const under = vi.fn()
    beforeEach(() => {
      under.mockClear()
      document.addEventListener('keydown', under)
      return () => document.removeEventListener('keydown', under)
    })

    it('closes the box and nothing under it', () => {
      const onOpenChange = vi.fn()
      render(<ShareChatWidget token="tok123" open onOpenChange={onOpenChange} />)
      fireEvent.keyDown(screen.getByLabelText('Ask a question'), { key: 'Escape' })
      expect(onOpenChange).toHaveBeenCalledExactlyOnceWith(false)
      expect(under).not.toHaveBeenCalled()
    })

    it('leaves the choosing first, and puts the keyboard back in the question', () => {
      const onOpenChange = vi.fn()
      render(<ShareChatWidget token="tok123" open onOpenChange={onOpenChange} />)
      fireEvent.click(screen.getByLabelText('Select part of the page to ask about'))
      expect(document.activeElement).toBe(screen.getByText('Cancel'))
      fireEvent.keyDown(document.activeElement, { key: 'Escape' })
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(document.activeElement).toBe(screen.getByLabelText('Ask a question'))
    })

    it('belongs to the input method while a word is being composed', () => {
      const onOpenChange = vi.fn()
      render(<ShareChatWidget token="tok123" open onOpenChange={onOpenChange} />)
      fireEvent.keyDown(screen.getByLabelText('Ask a question'), { key: 'Escape', isComposing: true })
      expect(onOpenChange).not.toHaveBeenCalled()
    })
  })

  it('keeps the keyboard in the question while the answer comes', async () => {
    let end
    global.fetch = vi.fn(() => new Promise(resolve => { end = () => resolve({ ok: true, body: { getReader: () => ({ read: async () => ({ done: true }) }) } }) }))
    render(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
    const input = screen.getByLabelText('Ask a question')
    fireEvent.change(input, { target: { value: 'How is it going?' } })
    fireEvent.submit(input.closest('form'))
    await waitFor(() => expect(input.readOnly).toBe(true))
    expect(input.disabled).toBe(false)
    expect(document.activeElement).toBe(input)
    end()
    await waitFor(() => expect(input.readOnly).toBe(false))
  })

  it('takes the part of the page a box is drawn over, and gives the keyboard back when it is cleared', () => {
    const task = document.body.appendChild(document.createElement('p'))
    task.dataset.ask = 'task:Wire it up'
    task.getBoundingClientRect = () => ({ left: 10, right: 90, top: 10, bottom: 30, width: 80, height: 20 })
    try {
      render(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
      fireEvent.click(screen.getByLabelText('Select part of the page to ask about'))
      const cover = screen.getByRole('application')
      cover.getBoundingClientRect = () => ({ left: 0, right: 900, top: 0, bottom: 900, width: 900, height: 900 })
      fireEvent.mouseDown(cover, { clientX: 5, clientY: 5 })
      fireEvent.mouseMove(cover, { clientX: 60, clientY: 40 })
      fireEvent.mouseUp(cover)
      expect(screen.getByTitle('Wire it up')).toBeTruthy()
      expect(screen.queryByTitle('true')).toBeNull()
      fireEvent.click(screen.getByLabelText('Clear the selection'))
      expect(document.activeElement).toBe(screen.getByLabelText('Ask a question'))
    } finally { task.remove() }
  })

  it('sends a question and renders the streamed reply', async () => {
    mockFetchStream([
      { type: 'text', text: 'The project is ' },
      { type: 'text', text: 'on track.' },
      { type: 'done' },
    ])

    render(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByLabelText('Ask a question'), { target: { value: 'How is it going?' } })
    fireEvent.click(screen.getByText('Ask'))

    expect(await screen.findByText('How is it going?')).toBeTruthy()
    await waitFor(() => expect(screen.getByText('The project is on track.')).toBeTruthy())

    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringMatching(/^\/share\/node\/tok123\/chat\?tz=.+/),
      expect.objectContaining({ method: 'POST', credentials: 'include' })
    )
  })

  it('shows a friendly message when the PIN session has expired mid-visit', async () => {
    global.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      body: null,
      json: async () => ({ detail: 'PIN verification required' }),
    })

    render(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByLabelText('Ask a question'), { target: { value: 'Anything?' } })
    fireEvent.click(screen.getByText('Ask'))

    expect(await screen.findByText(/session expired/i)).toBeTruthy()
  })

  it('surfaces a provider error event without crashing', async () => {
    mockFetchStream([
      { type: 'error', message: 'No LLM provider is configured.' },
      { type: 'done' },
    ])

    render(<ShareChatWidget token="tok123" open onOpenChange={() => {}} />)
    fireEvent.change(screen.getByLabelText('Ask a question'), { target: { value: 'Hello?' } })
    fireEvent.click(screen.getByText('Ask'))

    expect(await screen.findByText('No LLM provider is configured.')).toBeTruthy()
  })
})
