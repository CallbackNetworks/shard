import { act, render, screen } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import ShareView from '../ShareView'
import { getShareData } from '../../api/client'

vi.mock('../../api/client', async (original) => ({ ...(await original()), getShareData: vi.fn() }))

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

beforeEach(() => { getShareData.mockReset(); localStorage.setItem('share.lang', 'en') })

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
})
