import { act, fireEvent, render, screen, within, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import ShareView from '../ShareView'
import { getShareChanges, getShareData } from '../../api/client'
import { readerDay, writtenDay } from '../../utils/readerDay'

vi.mock('../../api/client', async (original) => ({ ...(await original()), getShareData: vi.fn(), getShareChanges: vi.fn() }))

globalThis.IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
globalThis.ResizeObserver = class { observe() {} unobserve() {} disconnect() {} }

const payload = {
  identity: { name: 'Relay' }, projects: [], summary: { total_projects: 0, total_tasks: 0, done_tasks: 0, overdue_tasks: 0 }, meta: {},
}
const answer = status => Object.assign(new Error('refused'), status ? { response: { status } } : {})

let client
function open() {
  client = new QueryClient()
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/share/n/tok']}><Routes><Route path="/share/n/:token" element={<ShareView />} /></Routes></MemoryRouter>
    </QueryClientProvider>,
  )
}
const again = () => act(async () => { client.refetchQueries(); await new Promise(r => setTimeout(r, 20)) })

beforeEach(() => { getShareData.mockReset(); getShareChanges.mockReset(); localStorage.setItem('share.lang', 'en') })

describe('a share link that does not open', () => {
  it('says so, and keeps saying so while it is asked about again', async () => {
    getShareData.mockRejectedValueOnce(answer(404))
    open()
    expect(await screen.findByText('Share link not found')).toBeTruthy()
    getShareData.mockReturnValueOnce(new Promise(() => {}))
    await again()
    expect(getShareData).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Share link not found')).toBeTruthy()
  })
})

describe('a share page that is already open', () => {
  it.each([[null], [502]])('stays up when asking again fails with %s', async (status) => {
    getShareData.mockResolvedValueOnce(payload)
    open()
    expect(await screen.findByRole('heading', { name: 'Relay' })).toBeTruthy()
    getShareData.mockRejectedValueOnce(answer(status))
    await again()
    expect(getShareData).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('heading', { name: 'Relay' })).toBeTruthy()
  })

  it('goes when the link is withdrawn', async () => {
    getShareData.mockResolvedValueOnce(payload)
    open()
    await screen.findByRole('heading', { name: 'Relay' })
    getShareData.mockRejectedValueOnce(answer(404))
    await again()
    expect(screen.getByText('Share link not found')).toBeTruthy()
  })
})

describe('the Structure door', () => {
  const task = (id, title, more = {}) => ({ id, title, status: 'todo', priority: 'medium', subtasks: [], blocked_by: [], blocking: [], ...more })
  const shared = tasks => ({
    identity: { id: 'p1', name: 'Relay' }, meta: { scope: 'project' }, land: { basis: 'added', start: Date.UTC(2026, 10, 1) },
    projects: [{ id: 'p1', name: 'Relay', status: 'active', tasks, decisions: [], land: { z: 3, anchors: [] } }],
    summary: { total_projects: 1, total_tasks: tasks.length, done_tasks: 0, overdue_tasks: 0 },
  })

  it('is there when something waits for something', async () => {
    getShareData.mockResolvedValueOnce(shared([task('t1', 'Read the spec'), task('t2', 'Write the client', { blocked_by: [{ id: 't1', title: 'Read the spec' }] })]))
    open()
    await screen.findByRole('heading', { name: 'Relay' })
    expect(screen.getAllByRole('button', { name: /^Structure/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('status').textContent).toContain('Read the spec')
  })

  // One project with nothing waiting: where its work is, the page has said at its top.
  it('is not there when it would have nothing to say', async () => {
    getShareData.mockResolvedValueOnce(shared([task('t1', 'Read the spec'), task('t2', 'Write the client')]))
    open()
    await screen.findByRole('heading', { name: 'Relay' })
    expect(screen.queryByRole('button', { name: /^Structure/ })).toBeNull()
    expect(screen.queryByRole('heading', { name: 'Structure' })).toBeNull()
  })

  describe('on the single screen', () => {
    const waiting = () => shared([task('t1', 'Read the spec'), task('t2', 'Write the client', { blocked_by: [{ id: 't1', title: 'Read the spec' }] })])
    const size = (w, h) => act(() => { Object.assign(window, { innerWidth: w, innerHeight: h }); window.dispatchEvent(new Event('resize')) })
    const was = { w: window.innerWidth, h: window.innerHeight }
    beforeEach(() => Object.assign(window, { innerWidth: 1440, innerHeight: 900 }))
    afterEach(() => { Object.assign(window, { innerWidth: was.w, innerHeight: was.h }); vi.restoreAllMocks() })
    const door = () => screen.getAllByRole('button', { name: /^Structure/ })[0]

    it('opens in a panel, and is in the page again once the window is too small for one', async () => {
      getShareData.mockResolvedValueOnce(waiting())
      open()
      await screen.findByRole('heading', { name: 'Relay' })
      expect(screen.queryByRole('heading', { name: 'Structure' })).toBeNull()
      door().focus()
      fireEvent.click(door())
      expect(within(screen.getByRole('dialog', { name: 'Structure' })).getByRole('status')).toBeTruthy()
      // Narrower, without a breakpoint of the old hook being crossed.
      const went = vi.fn(function () { return this.id })
      Element.prototype.scrollIntoView = went
      size(1000, 900)
      expect(screen.queryByRole('dialog')).toBeNull()
      expect(screen.getByRole('heading', { name: 'Structure' })).toBeTruthy()
      // The reader is taken to the section they had open, and the keyboard with them.
      await waitFor(() => expect(went.mock.results.map(r => r.value)).toEqual(['share-section-graph']))
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Structure' }))
      delete Element.prototype.scrollIntoView
      size(1440, 900)
      expect(screen.queryByRole('heading', { name: 'Structure' })).toBeNull()
      expect(screen.queryByRole('dialog')).toBeNull()
    })

    it('tells the words under the mountains how much of the page a panel takes', async () => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function () {
        return this.matches('.kt-share-peek') ? { left: 400, right: 1440, width: 1040 } : { left: 0, right: 0, width: 0 }
      })
      getShareData.mockResolvedValueOnce(waiting())
      open()
      const top = (await screen.findByRole('heading', { name: 'Relay' })).closest('header')
      expect(top.style.getPropertyValue('--cover')).toBe('')
      fireEvent.click(door())
      expect(top.style.getPropertyValue('--cover')).toBe('1040px')
      fireEvent.keyDown(document.body, { key: 'Escape' })
      expect(top.style.getPropertyValue('--cover')).toBe('')
    })

    it('keeps the keyboard in an open panel and on Ask beside it', async () => {
      // jsdom lays nothing out: every element counts as on screen.
      vi.spyOn(Element.prototype, 'getClientRects').mockReturnValue([{}])
      getShareData.mockResolvedValueOnce(waiting())
      open()
      await screen.findByRole('heading', { name: 'Relay' })
      fireEvent.click(door())
      const panel = screen.getByRole('dialog', { name: 'Structure' })
      const ask = screen.getByRole('button', { name: 'Ask a question about this page' })
      const inside = [...panel.querySelectorAll('button')]
      // From the last stop the keyboard goes round to the first, and back.
      ask.focus()
      fireEvent.keyDown(ask, { key: 'Tab' })
      expect(document.activeElement).toBe(inside[0])
      fireEvent.keyDown(inside[0], { key: 'Tab', shiftKey: true })
      expect(document.activeElement).toBe(ask)
      // From anywhere else on the page it comes into the panel.
      door().focus()
      fireEvent.keyDown(door(), { key: 'Tab' })
      expect(document.activeElement).toBe(inside[0])
    })
  })
})

describe('what the top of the page says of late work', () => {
  const shared = (due_date, overdue_tasks = 0) => ({
    ...payload, projects: [{ id: 'p1', name: 'Relay', status: 'active', decisions: [], land: { z: 3, anchors: [] }, tasks: [{ id: 't1', title: 'A', status: 'todo', priority: 'medium', subtasks: [], blocked_by: [], blocking: [], due_date }] }],
    land: { basis: 'added', start: Date.UTC(2026, 10, 1) }, summary: { total_projects: 1, total_tasks: 1, done_tasks: 0, overdue_tasks },
  })

  it.each([[null, false], ['2099-01-01T00:00:00+00:00', true]])('with a due date of %s, says that none has passed: %s', async (due, says) => {
    getShareData.mockResolvedValueOnce(shared(due))
    open()
    await screen.findByRole('heading', { name: 'Relay' })
    expect(!!screen.queryByText(/No task is past its due date/)).toBe(says)
  })
})

describe('the Activity door', () => {
  it('is there when something changed, and not on the word of an older server', async () => {
    const event = { at: new Date().toISOString(), kind: 'done', id: 't1', title: 'Ship it', project_id: 'p1' }
    getShareData.mockResolvedValueOnce({ ...payload, recent_activity: [{ action: 'task.done' }] })
    open()
    await screen.findByRole('heading', { name: 'Relay' })
    expect(screen.queryByText('Activity')).toBeNull()
    getShareData.mockResolvedValueOnce({ ...payload, changes: { events: [event], cut: false } })
    await again()
    expect(screen.getAllByText('Activity').length).toBeGreaterThan(0)
  })

  describe('with more than the page was sent', () => {
    const event = (day, title) => ({ at: `${day}T12:00:00Z`, day, kind: 'done', id: title, title, project_id: 'p1' })
    const newest = { events: [event('2026-06-02', 'Ship it')], cut: true, split: false }
    const door = () => {
      getShareData.mockResolvedValue({ ...payload, changes: newest })
      open()
      return screen.findByRole('button', { name: 'Show earlier' })
    }

    it('fetches it when asked, and keeps to the longer list', async () => {
      getShareChanges.mockResolvedValue({ events: [...newest.events, event('2026-05-01', 'Plan it')], cut: false, split: false })
      const more = await door()
      expect(getShareChanges).not.toHaveBeenCalled()
      await act(async () => { more.click(); await new Promise(r => setTimeout(r, 20)) })
      expect(getShareChanges).toHaveBeenCalledWith('tok', '2026-06-02')
      await again()
      expect(screen.getByText('Plan it')).toBeTruthy()
    })

    it('is not shortened by an answer that comes late', async () => {
      const ago = n => writtenDay(readerDay(Date.now()) - n)
      const near = event(ago(1), 'Near'), far = event(ago(8), 'Far')
      const come = {}
      getShareChanges.mockImplementation((_, to) => new Promise(yes => { come[to] = yes }))
      const page = { ...payload, changes: { events: [near], cut: true, split: false }, analytics: { heatmap: [{ date: ago(8), count: 1 }], by_project: [], pile: null, sprints: [], velocity: [] } }
      getShareData.mockResolvedValue(page)
      open()
      const settle = doIt => act(async () => { doIt(); await new Promise(r => setTimeout(r, 20)) })
      const more = await screen.findByRole('button', { name: 'Show earlier' })
      await settle(() => more.click())
      const strip = screen.getByRole('slider', { name: 'Updates by day' })
      for (const key of ['ArrowLeft', 'ArrowLeft', 'ArrowUp']) fireEvent.keyDown(strip, { key })
      const way = await screen.findByRole('button', { name: 'See this day in Activity' })
      await settle(() => way.click())
      await settle(() => come[ago(8)]({ events: [near, far], cut: true, split: false }))
      expect(screen.getByText('Far')).toBeTruthy()
      const at = document.activeElement
      expect(at.tagName).toBe('H3')
      await settle(() => come[ago(1)]({ events: [near], cut: true, split: false }))
      expect(document.activeElement).toBe(at)
      // With the keyboard out of it, the list takes what the page has.
      await settle(() => at.blur())
      getShareData.mockResolvedValue({ ...page, meta: { generated_at: 'later' } })
      await again()
      expect(screen.getByText('Far')).toBeTruthy()
      // And back to the day it was picked from, with the list as short as before.
      await settle(() => screen.getByRole('button', { name: 'Back to Analytics' }).click())
      expect(document.activeElement).toBe(strip)
      expect(strip.getAttribute('aria-valuetext')).toMatch(/:\s1\supdate\.$/)
      expect(screen.queryByRole('button', { name: 'Back to Analytics' })).toBeNull()
    })

    it('asks for the PIN again where it was given too long ago', async () => {
      getShareChanges.mockRejectedValue(answer(403))
      const more = await door()
      getShareData.mockResolvedValue({ identity: { name: 'Relay' }, meta: { requires_pin: true } })
      await act(async () => { more.click(); await new Promise(r => setTimeout(r, 20)) })
      expect(screen.queryByText('Ship it')).toBeNull()
    })
  })
})
