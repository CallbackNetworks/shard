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
