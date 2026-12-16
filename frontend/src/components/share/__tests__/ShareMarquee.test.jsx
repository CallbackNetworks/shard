import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'

import ShareMarquee from '../ShareMarquee'

// jsdom has none; the strip measures itself with one.
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }

const now = new Date().toISOString()
const log = (task_id, detail) => ({ action: 'task.progress_updated', task_id, detail, created_at: now })

afterEach(() => {
  document.documentElement.removeAttribute('data-motion')
  try { localStorage.clear() } catch { /* nothing kept */ }
})

describe('ShareMarquee', () => {
  it('tells each task once, its newest line', () => {
    render(<ShareMarquee activity={[log('t1', 'newest of t1'), log('t1', 'older of t1'), log('t2', 'only t2')]} />)
    expect(screen.queryAllByText('older of t1')).toHaveLength(0)
    expect(screen.getAllByText('newest of t1').length).toBeGreaterThan(0)
    expect(screen.getAllByText('only t2').length).toBeGreaterThan(0)
  })

  it('can be paused, and pausing stills the page', () => {
    document.documentElement.setAttribute('data-motion', 'full')
    render(<ShareMarquee activity={[log('t1', 'something')]} />)
    // The app's own default does not speak for a visitor: the system decides.
    expect(document.documentElement.hasAttribute('data-motion')).toBe(false)
    const pause = screen.getByRole('button', { name: 'Pause' })
    fireEvent.click(pause)
    expect(document.documentElement.getAttribute('data-motion')).toBe('reduced')
    expect(screen.getByRole('button', { name: 'Play' }).getAttribute('aria-pressed')).toBe('true')
  })
})
