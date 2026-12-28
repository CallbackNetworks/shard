import { fireEvent, render, screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import useWidth from '../../../hooks/useWidth'
import ShareScrollNav, { SECTIONS } from '../ShareScrollNav'

vi.mock('../../../hooks/useWidth')

/** A bar so wide, whose names need so much. */
let bar, names
const page = (props = {}) => (
  <>
    <ShareScrollNav activeSection="graph" {...props} />
    <p>Elsewhere</p>
    {SECTIONS.filter(s => !s.action).map(s => <section key={s.key} id={`share-section-${s.key}`} tabIndex={-1} />)}
  </>
)
const menu = () => screen.getByRole('button', { expanded: false })
const list = () => screen.queryByRole('list')

beforeEach(() => {
  localStorage.setItem('share.lang', 'en')
  bar = 900
  names = 360
  let nth = 0
  const bars = [{ current: null }, { current: null }]
  useWidth.mockReset().mockImplementation(() => (nth++ % 2 ? [bars[1], names] : [bars[0], bar]))
  Element.prototype.scrollIntoView = vi.fn()
})

describe('ShareScrollNav', () => {
  it('names every section where there is room, and says which is being read', () => {
    render(page())
    const nav = screen.getByRole('navigation', { name: 'Sections' })
    expect(within(nav).getAllByRole('button').map(b => b.textContent)).toEqual(['Overview', 'Decisions', 'Structure', 'Analytics', 'Activity', 'Ask'])
    expect(within(nav).getByRole('button', { current: true }).textContent).toBe('Structure')
    expect(screen.queryByRole('button', { expanded: false })).toBeNull()
  })

  it('names the one being read where they do not fit, and opens the rest', () => {
    bar = 320
    render(page())
    expect(menu().textContent).toBe('Structure')
    fireEvent.click(menu())
    expect(within(list()).getAllByRole('button').map(b => b.textContent)).toEqual(['Overview', 'Decisions', 'Structure', 'Analytics', 'Activity'])
    expect(within(list()).getByRole('button', { current: true }).textContent).toBe('Structure')
  })

  it('goes to the section chosen and takes the keyboard there', () => {
    bar = 320
    render(page())
    fireEvent.click(menu())
    fireEvent.click(within(list()).getByRole('button', { name: 'Activity' }))
    expect(list()).toBeNull()
    expect(document.activeElement.id).toBe('share-section-activity')
  })

  it('closes on Escape, on a press elsewhere and when the keyboard leaves it', () => {
    bar = 320
    render(page())
    for (const leave of [
      () => fireEvent.keyDown(document.activeElement, { key: 'Escape' }),
      () => fireEvent.pointerDown(screen.getByText('Elsewhere')),
      () => fireEvent.focusIn(screen.getByRole('button', { name: 'Ask' })),
    ]) {
      fireEvent.click(menu())
      expect(list()).toBeTruthy()
      leave()
      expect(list()).toBeNull()
    }
  })

  it('closes as the page is read on, but not under the keyboard', () => {
    bar = 320
    render(page())
    const scrollTo = y => { window.scrollY = y; fireEvent.scroll(window) }
    scrollTo(0)
    fireEvent.click(menu())
    scrollTo(40)
    expect(list()).toBeTruthy()
    within(list()).getByRole('button', { name: 'Activity' }).focus()
    scrollTo(120)
    expect(list()).toBeTruthy()
    screen.getByRole('button', { expanded: true }).focus()
    scrollTo(130)
    expect(list()).toBeNull()
    scrollTo(0)
  })

  it('keeps the keyboard when the bar changes shape', () => {
    const { rerender } = render(page())
    screen.getByRole('button', { name: 'Decisions' }).focus()
    bar = 320
    rerender(page())
    expect(document.activeElement).toBe(menu())
    bar = 900
    rerender(page())
    expect(document.activeElement.textContent).toBe('Structure')
    expect(document.activeElement.getAttribute('aria-current')).toBe('true')
  })

  it('hands Ask to the page and not to the scroll', () => {
    const onAction = vi.fn()
    render(page({ onAction }))
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }))
    expect(onAction).toHaveBeenCalledWith('ask')
  })
})
