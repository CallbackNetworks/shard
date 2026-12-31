import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'

import ShareStructure, { readStructure } from '../ShareStructure'

const NOW = new Date('2026-12-21T12:00:00Z')
const task = (id, title, more = {}) => ({ id, title, status: 'todo', priority: 'medium', subtasks: [], blocked_by: [], blocking: [], ...more })
const project = (id, name, tasks, more = {}) => ({ id, name, status: 'active', tasks, decisions: [], ...more })

// One person's link: two projects, a late task, a failed one, and one task waiting on another.
const person = (projects = [
  project('p1', 'Billing', [
    task('t1', 'Read the spec', { due_date: '2026-12-01T00:00:00Z' }),
    task('t2', 'Write the client', { blocked_by: [{ id: 't1', title: 'Read the spec' }] }),
    task('t3', 'Dump retention', { status: 'failed' }),
  ]),
  project('p2', 'Reports', [task('t4', 'Draw the chart'), task('t5', 'Shipped', { status: 'done' })]),
]) => ({ meta: { scope: 'identity' }, identity: { id: 'i1', name: 'Alex Chen' }, projects })

const alone = tasks => ({ meta: { scope: 'project' }, identity: { id: 'p1', name: 'Billing' }, projects: [project('p1', 'Billing', tasks)] })

const show = payload => render(<ShareStructure read={readStructure(payload, NOW)} />)
const row = name => screen.getByRole('button', { name: new RegExp(`^${name}`) })

describe('readStructure', () => {
  it('offers only the angles there is something to draw for', () => {
    expect(readStructure(person(), NOW).views).toEqual(['where', 'waits'])
    // One project is the page's own heading: where its work is has already been said.
    expect(readStructure(alone([task('t1', 'A'), task('t2', 'B', { blocked_by: [{ id: 't1', title: 'A' }] })]), NOW).views).toEqual(['waits'])
    expect(readStructure(alone([task('t1', 'A'), task('t2', 'B')]), NOW).views).toEqual([])
    expect(readStructure(alone([]), NOW).views).toEqual([])
    expect(readStructure(undefined, NOW).views).toEqual([])
  })

  it('does not name the only project on every task that waits', () => {
    const { waits } = readStructure(alone([task('t1', 'A'), task('t2', 'B', { blocked_by: [{ id: 't1', title: 'A' }] })]), NOW)
    expect([...waits.tasks.values()].every(t => t.project == null)).toBe(true)
    const many = readStructure(person(), NOW).waits
    expect(many.tasks.get('t1').project).toBeTruthy()
  })
})

describe('ShareStructure', () => {
  it('draws nothing when there is neither angle', () => {
    const { container } = show(alone([task('t1', 'A')]))
    expect(container.firstChild).toBeNull()
  })

  it('says where the work is, what a line is, and counts each project once', () => {
    show(person())
    expect(screen.getByRole('status').textContent).toContain('Billing')
    // A late task is on the page, so the line says what the orange end is.
    expect(screen.getByText('Each line is one unfinished task. An orange end is a late one.')).toBeTruthy()
    expect(screen.getByText('Pick a row to follow it.')).toBeTruthy()
    // Two open in Billing (the failed one is said apart), one in Reports; three under the person.
    expect(row('Billing').textContent).toContain('1 failed')
    // The number is the row's own, at its end; the rest goes with the name.
    expect([...row('Billing').querySelectorAll(':scope > em')].map(x => x.textContent)).toEqual(['2'])
    // Read out, it still comes first, and once.
    expect(row('Billing')).toHaveAccessibleName(/Billing 2 unfinished ?1 late ?also 1 failed$/)
    expect(within(row('Reports')).getByText('1')).toBeTruthy()
    expect(row('Alex Chen').textContent).toContain('3 unfinished')
  })

  it('draws a line for each unfinished task, each on a pixel of its own with a gap beside it', () => {
    const many = n => Array.from({ length: n }, (_, i) => task(`${n}-${i}`, `T${i}`))
    const { container } = show(person([project('p1', 'Billing', many(9)), project('p2', 'Reports', many(6))]))
    const lines = [...container.querySelectorAll('[data-tour="structure-map"] svg g > path:first-child')].flatMap(p => [...p.getAttribute('d').matchAll(/M([\d.]+) [\d.]+V/g)].map(m => +m[1])).sort((a, b) => a - b)
    expect(lines).toHaveLength(15)
    // A line a pixel wide is drawn as one only from the middle of a pixel.
    expect(lines.every(x => x % 1 === 0.5)).toBe(true)
    expect(lines.slice(1).every((x, i) => x - lines[i] >= 2)).toBe(true)
  })

  it('gives each project one band with a gap beside it where its lines do not fit, and brings out the one that is held', () => {
    const many = n => Array.from({ length: n }, (_, i) => task(`${n}-${i}`, `T${i}`))
    const { container } = show(person([project('p1', 'Billing', many(13)), project('p2', 'Reports', many(12)), project('p3', 'Search', many(11))]))
    const stems = () => [...container.querySelectorAll('[data-tour="structure-map"] svg g > path:first-child')]
    const bands = stems().map(p => [...p.getAttribute('d').matchAll(/M([\d.]+) [\d.]+V/g)].map(m => +m[1]).sort((a, b) => a - b))
    // Every pixel of a band is drawn once: one drawn twice stands out as a stripe.
    for (const xs of bands) expect(xs.slice(1).every((x, i) => x - xs[i] === 1)).toBe(true)
    expect(bands[0][0] - bands[1].at(-1)).toBe(2)
    expect(stems().every(p => p.getAttribute('stroke-opacity') === '.15')).toBe(true)
    fireEvent.click(container.querySelector('[data-id="p2"]'))
    expect(stems().map(p => p.getAttribute('stroke-opacity')).sort()).toEqual(['.15', '.15', '.28'])
  })

  it('draws the lines of a very full project as one shape', () => {
    const many = n => Array.from({ length: n }, (_, i) => task(`${n}-${i}`, `T${i}`))
    const { container } = show(person([project('p1', 'Billing', many(90)), project('p2', 'Reports', many(4))]))
    const [full, few] = container.querySelectorAll('[data-tour="structure-map"] svg g')
    expect([...full.children].map(p => [p.getAttribute('fill-opacity'), p.getAttribute('stroke-opacity')])).toEqual([['.15', null], [null, null]])
    expect(few.querySelector('[fill-opacity]')).toBeNull()
  })

  it('leaves the orange out of the words when nothing is late', () => {
    show(person([project('p1', 'Billing', [task('t1', 'A')]), project('p2', 'Reports', [task('t4', 'B')])]))
    expect(screen.getByText('Each line is one unfinished task.')).toBeTruthy()
  })

  it('has no tabs for a single angle', () => {
    show(alone([task('t1', 'A'), task('t2', 'B', { blocked_by: [{ id: 't1', title: 'A' }] })]))
    expect(screen.queryByRole('navigation')).toBeNull()
    expect(screen.getByRole('status').textContent).toContain('A')
  })

  it('holds a row when it is picked, and lets go from the link or with Escape', () => {
    show(person())
    fireEvent.click(row('Reports'))
    expect(row('Reports').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('status').querySelector('h3').textContent).toBe('Reports')
    expect(screen.queryByText('Pick a row to follow it.')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'show everything' }))
    expect(row('Reports').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByText('Pick a row to follow it.')).toBeTruthy()

    fireEvent.click(row('Billing'))
    // Escape is the panel's when nothing is held; while a row is, it lets go and goes no further.
    let reached = false
    const outer = () => { reached = true }
    window.addEventListener('keydown', outer)
    fireEvent.keyDown(document.body, { key: 'Escape' })
    window.removeEventListener('keydown', outer)
    expect(reached).toBe(false)
    expect(row('Billing').getAttribute('aria-pressed')).toBe('false')
  })

  it('says a folded row is closed, and opens it', () => {
    const done = (id, name) => project(id, name, [task(`${id}-t`, 'Shipped', { status: 'done' })])
    const { container } = show(person([project('p1', 'Billing', [task('t1', 'Read the spec')]), done('p2', 'Reports'), done('p3', 'Search'), done('p4', 'Mail')]))
    const fold = container.querySelector('button[aria-expanded="false"]')
    expect(fold).toBeTruthy()
    expect(screen.queryByRole('button', { name: /^Search/ })).toBeNull()
    fireEvent.click(fold)
    expect(container.querySelector('button[aria-expanded]')).toBeNull()
    expect(row('Search')).toBeTruthy()
  })

  it('leaves Escape to a box opened over the page', () => {
    show(person())
    const ask = document.body.appendChild(Object.assign(document.createElement('div'), { innerHTML: '<input />' }))
    ask.setAttribute('role', 'dialog')
    try {
      fireEvent.click(row('Billing'))
      fireEvent.keyDown(ask.firstChild, { key: 'Escape' })
      expect(row('Billing').getAttribute('aria-pressed')).toBe('true')
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(row('Billing').getAttribute('aria-pressed')).toBe('false')
    } finally { ask.remove() }
  })

  it('picking the held row again lets go of it', () => {
    show(person())
    fireEvent.click(row('Reports'))
    fireEvent.click(row('Reports'))
    expect(row('Reports').getAttribute('aria-pressed')).toBe('false')
  })

  it('turns to what waits for what, and follows a chain from either end', () => {
    show(person())
    fireEvent.click(screen.getByRole('button', { name: 'What waits for what' }))
    expect(screen.getByRole('button', { name: 'What waits for what' }).getAttribute('aria-current')).toBe('true')
    const status = screen.getByRole('status')
    expect(status.textContent).toContain('Read the spec')
    fireEvent.click(screen.getByRole('button', { name: /Write the client/ }))
    expect(screen.getByRole('button', { name: /Write the client/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: 'show everything' })).toBeTruthy()
  })

  it('keeps the room the words have needed, so no row moves up under a finger', () => {
    // A stand-in for layout: the sentence is as wide and as tall as it is long, and the
    // room it stands in is always 300 wide.
    const said = el => el.firstChild?.getAttribute?.('role') === 'status'
    const wide = vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function () { return said(this) ? this.textContent.length : 300 })
    const tall = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () { return { height: said(this) ? this.textContent.length : 0 } })
    try {
      show(person())
      const words = screen.getByRole('status').parentElement.parentElement, kept = () => parseFloat(words.style.minHeight)
      const first = kept(), lengths = [screen.getByRole('status').textContent.length]
      for (const name of ['Billing', 'Reports', 'Alex Chen']) {
        fireEvent.click(row(name))
        lengths.push(screen.getByRole('status').textContent.length)
        expect(kept()).toBe(Math.max(...lengths))
      }
      // The case this is for: something said after the longest was shorter than it.
      expect(lengths.at(-1) < Math.max(...lengths) || lengths[0] > Math.min(...lengths)).toBe(true)
      expect(kept()).toBeGreaterThanOrEqual(first)
    } finally { wide.mockRestore(); tall.mockRestore() }
  })

  describe('with work the link does not show', () => {
    const out = (waits_for = [], waited_by = []) => ({ unshared: { waits_for, waited_by } })
    // Numbers are bound to their nouns with a space that does not break.
    const said = () => screen.getByRole('status').textContent.replaceAll('\u00a0', ' ')

    it('is there when every wait leads out, and never says such a task can start', () => {
      show(alone([task('t1', 'Write it', out([1]))]))
      expect(said()).toBe('“Write it” waits for 1 task not shared here')
      expect(row('Write it').textContent).toContain('waits for 1 task not shared here')
      expect(row('Write it').textContent).not.toContain('can start now')
    })

    it('counts it with the rest and says how many are not shown', () => {
      show(alone([task('t1', 'First'), task('t2', 'Then', { blocked_by: [{ id: 't1', title: 'First' }], ...out([1], [2, 3]) })]))
      expect(said()).toContain('“First” is holding up 3 tasks')
      // It would not start with First done: something out there holds it too.
      expect(said()).not.toContain('lets the next one start')
      expect(said()).toContain('2 of the 3 are not shared here.')
      fireEvent.click(row('Then'))
      expect(said()).toContain('“Then” waits for 2 other tasks')
      expect(said()).toContain('2 tasks wait for it in turn. The one to start with is “First”. One of the 2 is not shared here.')
    })

    it('does not send anybody to a beginning that is held up itself', () => {
      show(alone([task('t1', 'First', out([1])), task('t2', 'Then', { blocked_by: [{ id: 't1', title: 'First' }] })]))
      fireEvent.click(row('Then'))
      expect(said()).not.toContain('start with')
      expect(said()).toContain('One of the 2 is not shared here.')
    })

    it('says it is only holding up work that is not shown', () => {
      show(alone([task('t1', 'First', out([], [1, 2]))]))
      expect(said()).toContain('“First” is holding up 2 tasks not shared here')
    })
  })

  it('sets every sentence about a wait out of sight, so the longest decides the room', () => {
    show(alone([task('t1', 'First'), task('t2', 'Then', { blocked_by: [{ id: 't1', title: 'First' }] })]))
    const room = screen.getByRole('status').parentElement
    const unsaid = [...room.querySelectorAll(':scope > [aria-hidden]')].map(x => x.textContent)
    expect(unsaid).toHaveLength(2)
    for (const name of ['First', 'Then']) {
      fireEvent.click(row(name))
      expect(unsaid).toContain(screen.getByRole('status').textContent)
    }
  })

  it('never says that failed work can start now', () => {
    const first = ['a', 'b', 'c'].map((id, i) => task(id, `First ${id}`, i ? {} : { status: 'failed' }))
    show(alone([...first, task('z', 'Then', { blocked_by: first.map(x => ({ id: x.id, title: x.title })) })]))
    expect(row('First a').textContent).not.toContain('can start now')
    expect(row('First b').textContent).toContain('can start now')
    fireEvent.click(row('Then'))
    expect(screen.getByRole('status').textContent).toContain('2 of them can be started now.')
  })

  it('lets go by itself when what was held is no longer in the data', () => {
    // The page reads its data again every half minute.
    const { rerender } = show(person())
    fireEvent.click(row('Reports'))
    const without = person([person().projects[0], project('p3', 'Search', [task('t9', 'Index it')])])
    act(() => rerender(<ShareStructure read={readStructure(without, NOW)} />))
    expect(screen.queryByRole('button', { name: 'show everything' })).toBeNull()
    expect(screen.getByText(/Each line is one unfinished task/)).toBeTruthy()
  })
})
