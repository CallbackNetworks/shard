import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ShareMap, { hasMap } from '../ShareMap'

// jsdom has neither; the structure reveals itself on scroll and measures its frame.
globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }

const task = (id, status = 'todo') => ({ id, title: `Task ${id}`, status })
const projects = [
  { id: 'p1', name: 'Relay', status: 'active', tasks: [task('t1'), task('t2', 'done')], decisions: [] },
  { id: 'p2', name: 'Atlas', status: 'active', tasks: [task('t3')], decisions: [] },
  { id: 'p3', name: 'Empty', status: 'active', tasks: [], decisions: [] },
]
const payload = { meta: { scope: 'identity' }, identity: { id: 'i1', name: 'Me' }, projects }

describe('hasMap', () => {
  it('needs something to draw', () => {
    expect(hasMap([])).toBe(false)
    expect(hasMap([projects[2]])).toBe(false)
    expect(hasMap([{ ...projects[2], decisions: [{ id: 'd1' }] }])).toBe(true)
    expect(hasMap(projects)).toBe(true)
  })
})

describe('ShareMap', () => {
  it('opens several projects divided by size, and offers each that has something to draw', () => {
    render(<ShareMap payload={payload} projects={projects} />)
    expect(screen.getByRole('button', { name: 'All projects' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getAllByRole('img', { name: "Every project's work, divided" }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Relay' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Empty' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Open the relations of Empty' })).toBeNull()
  })

  it('a project opens its structure alone, and all of them is one click back', () => {
    render(<ShareMap payload={payload} projects={projects} />)
    fireEvent.click(screen.getByRole('button', { name: 'Open the relations of Atlas' }))
    expect(screen.getByText('Structure · Atlas')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'All projects' }))
    expect(screen.queryByText('Structure · Atlas')).toBeNull()
  })

  it('a share of one project starts on that project, with nothing to choose', () => {
    render(<ShareMap payload={payload} projects={[projects[0]]} />)
    expect(screen.getByText('Structure · Relay')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'All projects' })).toBeNull()
  })
})
