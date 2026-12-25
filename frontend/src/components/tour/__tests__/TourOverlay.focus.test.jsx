import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router'

const tourState = { current: null }
vi.mock('../TourContext', () => ({ useTour: () => tourState.current }))
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k) => k }) }))

import TourOverlay from '../TourOverlay'

const idle = { active: false, tour: null, step: null, index: 0, total: 0, advance() {}, back() {}, stop() {} }
const running = {
  ...idle,
  active: true,
  tour: { id: 'x', nameKey: 'x.name', steps: [{ id: 'one', anchor: '#anchor' }] },
  step: { id: 'one', anchor: '#anchor' },
  total: 1,
}

const show = () => render(<MemoryRouter><TourOverlay /></MemoryRouter>)

describe('TourOverlay keyboard focus', () => {
  beforeEach(() => {
    document.body.innerHTML = '<button id="compass">tour</button><div id="anchor">here</div><input id="field" />'
    Element.prototype.scrollIntoView = vi.fn()
  })

  it('moves focus into the bubble when the tour opens', () => {
    document.getElementById('compass').focus()
    tourState.current = running
    show()
    expect(document.activeElement).toBe(document.querySelector('[role="dialog"] [tabindex="-1"]'))
  })

  it('hands focus back to where it came from when the tour closes', () => {
    const compass = document.getElementById('compass')
    compass.focus()
    tourState.current = running
    const view = show()
    tourState.current = idle
    act(() => view.rerender(<MemoryRouter><TourOverlay /></MemoryRouter>))
    expect(document.querySelector('[role="dialog"]')).toBeNull()
    expect(document.activeElement).toBe(compass)
  })

  it('leaves focus alone when the reader moved it during the tour', () => {
    document.getElementById('compass').focus()
    tourState.current = running
    const view = show()
    const field = document.getElementById('field')
    field.focus()
    tourState.current = idle
    act(() => view.rerender(<MemoryRouter><TourOverlay /></MemoryRouter>))
    expect(document.activeElement).toBe(field)
  })

  it('does not take the keys from somebody typing when a tour starts by itself', () => {
    const field = document.getElementById('field')
    field.focus()
    tourState.current = running
    show()
    expect(document.activeElement).toBe(field)
  })
})
