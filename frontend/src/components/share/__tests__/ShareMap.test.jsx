import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ShareMap, { hasMap, mountainsOf } from '../ShareMap'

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
  it('needs something to put on the terrain or to draw', () => {
    expect(hasMap([])).toBe(false)
    expect(hasMap([projects[2]])).toBe(false)
    expect(hasMap([{ ...projects[2], decisions: [{ id: 'd1' }] }])).toBe(true)
    expect(hasMap(projects)).toBe(true)
  })
})

describe('mountainsOf', () => {
  it('lights a project by its last 30 days and dates it by its last activity', () => {
    const today = Date.parse('2026-11-22T12:00:00')
    const [m] = mountainsOf([projects[0]], [{ id: 'p1', days: [
      { date: '2026-11-20', count: 3 }, { date: '2026-09-01', count: 9 }, { date: '2026-11-21', count: 0 },
    ] }], today)
    expect(m.heat).toBe(3)
    expect(m.lastActive).toBe(2)
  })
})

describe('ShareMap', () => {
  it('opens on the terrain and offers each project that has something to draw', () => {
    render(<ShareMap payload={payload} projects={projects} analytics={{ by_project: [] }} />)
    expect(screen.getByText(/^Terrain · width/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Terrain' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Relay' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Empty' })).toBeNull()
    expect(screen.getByRole('button', { name: 'All projects' })).toBeTruthy()
  })

  it('a summit opens that project alone, and the terrain is one click back', () => {
    render(<ShareMap payload={payload} projects={projects} analytics={{ by_project: [] }} />)
    fireEvent.click(screen.getByText('RELAY'))
    expect(screen.getByText('Structure · Relay')).toBeTruthy()
    expect(screen.queryByText(/^Terrain · width/)).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: '← Terrain' }))
    expect(screen.getByText(/^Terrain · width/)).toBeTruthy()
  })

  it('starts on the structure when no project has tasks to raise a mountain', () => {
    const flat = [{ id: 'p1', name: 'Rules', status: 'active', tasks: [], decisions: [
      { id: 'd1', name: 'One', decision_status: 'accepted', supersedes: [], superseded_by: [], governs: [] },
    ] }]
    render(<ShareMap payload={{ ...payload, projects: flat }} projects={flat} analytics={{ by_project: [] }} />)
    expect(screen.queryByRole('button', { name: /Terrain/ })).toBeNull()
    expect(screen.queryByText(/^Terrain · width/)).toBeNull()
    expect(screen.getByText('Structure · Rules')).toBeTruthy()
  })
})
