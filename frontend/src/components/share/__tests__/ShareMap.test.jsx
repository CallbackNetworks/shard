import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ShareMap, { hasMap, mountainsOf, ShareTerrain } from '../ShareMap'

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
  it('opens on the wind map and offers each project that has something to draw', () => {
    render(<ShareMap payload={payload} projects={projects} analytics={{ by_project: [] }} />)
    expect(screen.getAllByText(/^Wind · each project/).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Map' }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'Relay' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Empty' })).toBeNull()
    expect(screen.getByRole('button', { name: 'All projects' })).toBeTruthy()
  })

  it('a project opens its structure alone, and the map is one click back', () => {
    render(<ShareMap payload={payload} projects={projects} analytics={{ by_project: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: 'Relay' }))
    expect(screen.getByText('Structure · Relay')).toBeTruthy()
    expect(screen.queryAllByText(/^Wind · each project/)).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: '← Map' }))
    expect(screen.getAllByText(/^Wind · each project/).length).toBeGreaterThan(0)
  })

  it('all projects is a treemap, and a project block opens that project\'s relations', () => {
    render(<ShareMap payload={payload} projects={projects} analytics={{ by_project: [] }} />)
    fireEvent.click(screen.getByRole('button', { name: 'All projects' }))
    expect(screen.getAllByRole('img', { name: "Every project's work, divided" }).length).toBeGreaterThan(0)
    // A project with no tasks has no block.
    expect(screen.queryByRole('button', { name: 'Open the relations of Empty' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Open the relations of Atlas' }))
    expect(screen.getByText('Structure · Atlas')).toBeTruthy()
  })

  it('starts on the structure when no project has tasks to raise a storm', () => {
    const flat = [{ id: 'p1', name: 'Rules', status: 'active', tasks: [], decisions: [
      { id: 'd1', name: 'One', decision_status: 'accepted', supersedes: [], superseded_by: [], governs: [] },
    ] }]
    render(<ShareMap payload={{ ...payload, projects: flat }} projects={flat} analytics={{ by_project: [] }} />)
    expect(screen.queryByRole('button', { name: 'Map' })).toBeNull()
    expect(screen.queryAllByText(/^Wind · each project/)).toHaveLength(0)
    expect(screen.getByText('Structure · Rules')).toBeTruthy()
  })
})

describe('ShareTerrain', () => {
  it('draws nothing when no project holds a task', () => {
    const { container } = render(<ShareTerrain projects={[projects[2]]} analytics={{ by_project: [] }} />)
    expect(container.innerHTML).toBe('')
  })

  it('puts each project with tasks on the terrain, and a summit opens that project', () => {
    const opened = []
    render(<ShareTerrain projects={projects} analytics={{ by_project: [] }} onOpen={id => opened.push(id)} />)
    expect(screen.getByRole('img', { name: /^Relay: 1 open of 2 tasks/ })).toBeTruthy()
    fireEvent.click(screen.getByText('ATLAS'))
    expect(opened).toEqual(['p2'])
  })
})
