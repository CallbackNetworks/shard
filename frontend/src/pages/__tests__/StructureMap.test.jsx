import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { beforeEach, describe, expect, it, vi } from 'vitest'

import StructureMap from '../StructureMap'
import { attachNodeEdge, detachNodeEdge, getGraphMap, getNodeTypes } from '../../api/client'

vi.mock('../../api/client', async (original) => ({ ...(await original()), getGraphMap: vi.fn(), getNodeTypes: vi.fn(), attachNodeEdge: vi.fn(), detachNodeEdge: vi.fn() }))
const focus = vi.hoisted(() => ({ target: null }))
vi.mock('../../context/IdentityFocusContext', () => ({ useIdentityFocus: () => ({ focusTarget: focus.target }) }))

const TYPES = [
  ...['organization', 'identity', 'project', 'goal'].map(key => ({ key, label: key, roles: ['container'] })),
  { key: 'task', label: 'Task', roles: ['task'] }, { key: 'decision', label: 'Decision', roles: [] },
]
// Noon five days back, so that it is five days late whatever the hour the suite runs at.
const LATE = (() => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - 5); return d.toISOString() })()
const node = (id, type, title, extra = {}) => ({ id, type, title, status: type === 'project' ? 'active' : null, due_date: null, ...extra })
const task = (id, title, extra = {}) => node(id, 'task', title, { status: 'todo', ...extra })
const edge = (source_id, target_id, rel_type = 'contains') => ({ source_id, target_id, rel_type })
const slice = () => ({
  nodes: [
    node('org', 'organization', 'Harbor'), node('ann', 'identity', 'Ann'), node('bob', 'identity', 'Bob'),
    node('site', 'project', 'Website'), node('shop', 'project', 'Shop'), node('lone', 'project', 'Lone one'),
    task('t1', 'Pick a host', { due_date: LATE }), task('t2', 'Move the files'), task('t3', 'Tell everyone'), task('t4', 'Take a photo'), task('t5', 'Ask around'),
  ],
  edges: [
    edge('org', 'ann'), edge('org', 'bob'), edge('ann', 'site'), edge('bob', 'shop', 'owns'),
    edge('site', 't1'), edge('site', 't2'), edge('site', 't3'), edge('shop', 't4'), edge('lone', 't5'),
    edge('t2', 't1', 'depends_on'), edge('t3', 't2', 'depends_on'),
  ],
})

const Address = () => {
  const go = useNavigate()
  return <><output data-testid="where">{useLocation().search}</output><button type="button" onClick={() => go(-1)}>back</button></>
}
function open(path = '/structure') {
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <MemoryRouter initialEntries={[path]}><StructureMap /><Address /></MemoryRouter>
    </QueryClientProvider>,
  )
}
const headline = name => screen.findByRole('heading', { level: 1, name })
const where = () => screen.getByTestId('where').textContent
const press = name => fireEvent.click(screen.getByRole('button', { name }))
const link = name => screen.getByRole('link', { name })

beforeEach(() => {
  focus.target = null
  getGraphMap.mockReset().mockResolvedValue(slice())
  getNodeTypes.mockReset().mockResolvedValue(TYPES)
  attachNodeEdge.mockReset().mockResolvedValue({})
  detachNodeEdge.mockReset().mockResolvedValue({})
})

describe('where the work is', () => {
  it('answers with the place that has the most, and links to the same tasks it counted', async () => {
    open()
    expect(await headline('More than half of the work is in Harbor')).toBeInTheDocument()
    expect(screen.getByText(/Every line is one of 5 unfinished tasks/)).toBeInTheDocument()
    expect(link('See what is unfinished')).toHaveAttribute('href', '/?tab=tasks&only=open')
    expect(screen.getByRole('button', { name: /^Website\s+under Ann\s+3 unfinished\s*1 late/ })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Shop\s+belongs to Bob, not filed there\s+1 unfinished/ })).toBeInTheDocument()
    // Asked for everything: the server gives fewer unless it is told how many.
    expect(getGraphMap).toHaveBeenCalledWith({ limit: 5000 })
  })

  it('picks out what is pressed, says it in the address, and lets go again', async () => {
    open()
    await headline(/More than half/)
    press(/^Website/)
    expect(await headline('Website is under Ann')).toBeInTheDocument()
    expect(where()).toBe('?at=site')
    expect(screen.getByRole('button', { name: /^Website/ })).toHaveFocus()
    expect(screen.getByRole('button', { name: /^Website/ })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText(/All 3 tasks are unfinished. The oldest is 5 days late./)).toBeInTheDocument()
    expect(link('Open the project')).toHaveAttribute('href', '/projects/site')
    fireEvent.keyDown(document.body, { key: 'Escape' })
    expect(await headline(/More than half/)).toBeInTheDocument()
    expect(where()).toBe('')
    expect(screen.getByRole('button', { name: /^Website/ })).toHaveFocus()
    press(/^Website/); press(/^Website/)
    expect(await headline(/More than half/)).toBeInTheDocument()
  })

  it('goes back to what was picked before', async () => {
    open('/structure')
    await headline(/More than half/)
    press(/^Ann/)
    expect(await headline('All of Ann’s work is Website')).toBeInTheDocument()
    press(/^Bob/)
    expect(await headline('All of Bob’s work is Shop')).toBeInTheDocument()
    press('back')
    expect(await headline('All of Ann’s work is Website')).toBeInTheDocument()
    await waitFor(() => expect(screen.getByRole('button', { name: /^Ann/ })).toHaveFocus())
    press('show everything')
    expect(await headline(/More than half/)).toBeInTheDocument()
  })

  it('shows everything for a link to something that is gone', async () => {
    open('/structure?at=gone')
    expect(await headline('More than half of the work is in Harbor')).toBeInTheDocument()
  })

  it('files a project under the persona it belongs to, and takes it back', async () => {
    const filed = slice()
    filed.edges.push(edge('bob', 'shop'))
    open('/structure?at=shop')
    expect(await headline('Shop belongs to Bob but is not filed there')).toBeInTheDocument()
    getGraphMap.mockResolvedValue(filed)
    press('File it there')
    expect(await screen.findByText('Shop is now under Bob.')).toBeInTheDocument()
    expect(attachNodeEdge).toHaveBeenCalledWith('bob', { target_id: 'shop', rel_type: 'contains' })
    expect(await headline('Shop is under Bob')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'File it there' })).toBeNull()
    getGraphMap.mockResolvedValue(slice())
    press('Undo')
    expect(await headline('Shop belongs to Bob but is not filed there')).toBeInTheDocument()
    expect(detachNodeEdge).toHaveBeenCalledWith('bob', 'shop', 'contains')
  })

  it('keeps the way back until something else is chosen', async () => {
    open('/structure?at=shop')
    await headline(/Shop belongs to Bob/)
    press('File it there')
    await screen.findByText('Shop is now under Bob.')
    press(/^Website/)
    expect(screen.queryByText('Shop is now under Bob.')).toBeNull()
  })

  it('says so when filing did not work', async () => {
    attachNodeEdge.mockRejectedValue(new Error('no'))
    open('/structure?at=shop')
    await headline(/Shop belongs to Bob/)
    press('File it there')
    expect(await screen.findByText('Shop could not be filed. Nothing was changed.')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  it('offers a place to a project nobody holds', async () => {
    open('/structure?at=lone')
    expect(await headline('Lone one is not filed anywhere')).toBeInTheDocument()
    press('File it somewhere')
    const under = screen.getByRole('combobox', { name: 'Under' })
    expect(under).toHaveFocus()
    expect(within(under).getAllByRole('option').map(x => x.textContent)).toEqual(['Choose…', 'Ann', 'Bob', 'Harbor'])
    expect(screen.getByRole('button', { name: 'File it there' })).toBeDisabled()
    fireEvent.change(under, { target: { value: 'ann' } })
    const filed = slice()
    filed.edges.push(edge('ann', 'lone'))
    getGraphMap.mockResolvedValue(filed)
    press('File it there')
    expect(await screen.findByText('Lone one is now under Ann.')).toBeInTheDocument()
    expect(attachNodeEdge).toHaveBeenCalledWith('ann', { target_id: 'lone', rel_type: 'contains' })
    expect(await headline('Lone one is under Ann')).toBeInTheDocument()
    getGraphMap.mockResolvedValue(slice())
    press('Undo')
    expect(await headline('Lone one is not filed anywhere')).toBeInTheDocument()
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('lets go of the choosing before it lets go of the project', async () => {
    open('/structure?at=lone')
    await headline(/Lone one/)
    press('File it somewhere')
    fireEvent.keyDown(screen.getByRole('combobox'), { key: 'Escape' })
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(where()).toBe('?at=lone')
  })

  it('does not call failed work finished', async () => {
    const broke = slice()
    broke.nodes.find(n => n.id === 't5').status = 'failed'
    broke.nodes.find(n => n.id === 't4').status = 'failed'
    broke.nodes.push(task('t6', 'Hang it up', { status: 'done' }))
    broke.edges.push(edge('shop', 't6'))
    getGraphMap.mockResolvedValue(broke)
    open('/structure?at=lone')
    await headline(/Lone one/)
    expect(screen.getByText('Its one task failed.')).toBeInTheDocument()
    press(/^Shop/)
    expect(await screen.findByText('All 2 tasks are closed. 1 failed.')).toBeInTheDocument()
  })

  it('starts at the focus', async () => {
    focus.target = { id: 'ann', name: 'Ann', type: 'identity', project_ids: ['site'] }
    open()
    expect(await headline('All of Ann’s work is Website')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Shop/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Harbor/ })).toBeNull()
  })
})

describe('what waits for what', () => {
  it('names the task that holds up the most, and draws who waits', async () => {
    open()
    await headline(/More than half/)
    press('What waits for what')
    expect(where()).toBe('?view=waits')
    expect(await headline('“Pick a host” is holding up 2\u00a0tasks')).toBeInTheDocument()
    expect(screen.getByText('Nothing is in its way, and it is 5 days late. Finishing it lets the next one start.')).toBeInTheDocument()
    expect(link('Open the task')).toHaveAttribute('href', '/projects/site?focus=t1')
    press(/^Tell everyone\s+waits for Move the files/)
    expect(await headline('“Tell everyone” waits for 2\u00a0other\u00a0tasks')).toBeInTheDocument()
    expect(screen.getByText('The one to start with is “Pick a host”.')).toBeInTheDocument()
    expect(where()).toBe('?view=waits&at=t3')
  })

  it('has no picture when nothing waits, and says where an order is made', async () => {
    getGraphMap.mockResolvedValue({ ...slice(), edges: slice().edges.filter(e => e.rel_type !== 'depends_on') })
    const { container } = open('/structure?view=waits')
    expect(await headline('No task is waiting for another')).toBeInTheDocument()
    expect(container.querySelector('[data-tour="structure-map"]')).toBeNull()
  })
})

describe('when there is nothing to draw', () => {
  const only = ids => { const all = slice(); return { nodes: all.nodes.filter(n => ids.includes(n.id)), edges: all.edges.filter(e => ids.includes(e.source_id) && ids.includes(e.target_id)) } }
  it('offers a first project', async () => {
    getGraphMap.mockResolvedValue({ nodes: [], edges: [] })
    open()
    expect(await headline('There is no work to draw yet')).toBeInTheDocument()
    expect(link('New project')).toHaveAttribute('href', '/?new=project')
  })
  it('says one project in words', async () => {
    getGraphMap.mockResolvedValue(only(['lone', 't5']))
    const { container } = open()
    expect(await headline('All the work is in Lone one')).toBeInTheDocument()
    expect(container.querySelector('[data-tour="structure-map"]')).toBeNull()
  })
  it('says when everything is finished', async () => {
    getGraphMap.mockResolvedValue(only(['lone', 'shop']))
    open()
    expect(await headline('Nothing is unfinished')).toBeInTheDocument()
    expect(screen.getByText('All done')).toBeInTheDocument()
  })
  it('says what failed when nothing is left to do', async () => {
    const left = only(['lone', 'shop', 't5'])
    left.nodes.find(n => n.id === 't5').status = 'failed'
    getGraphMap.mockResolvedValue(left)
    open()
    expect(await headline('Nothing is unfinished, but 1 task failed')).toBeInTheDocument()
    expect(screen.queryByText('All done')).toBeNull()
    expect(link('See what failed')).toHaveAttribute('href', '/?tab=tasks&only=failed')
  })
  it('says when there is no answer, and asks again', async () => {
    getGraphMap.mockRejectedValue(new Error('down'))
    open()
    expect(await headline('The hierarchy did not load.')).toBeInTheDocument()
    getGraphMap.mockResolvedValue(slice())
    press('Try again')
    expect(await headline(/More than half/)).toHaveFocus()
  })
})

describe('where there is no room for a picture', () => {
  it('is a list in the same order, with where else a project is in words', async () => {
    const both = slice()
    both.edges.push(edge('bob', 'site'))
    getGraphMap.mockResolvedValue(both)
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(358)
    try {
      const { container } = open()
      await headline(/More than half/)
      const list = within(container.querySelector('[data-tour="structure-map"]'))
      expect(list.getAllByRole('button').map(x => x.textContent.replace(/\s+/g, ' ').trim().slice(0, 14))).toEqual(['Harbor4 unfini', 'Bob4 unfinishe', 'Website also i', 'Shop not filed', 'Ann3 unfinishe', 'Website also i', 'Lone one1 unfi'])
      // The row that was pressed is the one held, not the same project further up.
      const second = list.getAllByRole('button', { name: /^Website/ })[1]
      fireEvent.click(second)
      await headline('Website is under both Ann and Bob')
      expect(list.getAllByRole('button', { name: /^Website/ }).map(x => x.getAttribute('aria-pressed'))).toEqual(['false', 'true'])
      expect(list.getAllByRole('button', { name: /^Website/ })[1]).toHaveFocus()
      // And it is the one let go of.
      fireEvent.keyDown(document.body, { key: 'Escape' })
      await headline(/More than half/)
      expect(list.getAllByRole('button', { name: /^Website/ })[1]).toHaveFocus()
    } finally { width.mockRestore() }
  })

  it('keeps the row that is pressed under the finger, though the words over it shrink', async () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(358)
    // The words are 300 high, and 40 less once something is picked out; the list is under them.
    let scrolled = 0, grown = 0
    const picked = () => !!document.querySelector('[aria-pressed="true"]')
    const spare = () => parseFloat(document.querySelector('[data-tour="structure-answer"]').parentElement.style.marginBottom) || 0
    const at = () => 500 - (picked() ? 40 - grown : 0) + spare() - scrolled
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function () {
      const top = this.dataset.row ? at() : 0, height = this.dataset.row ? 44 : picked() ? 260 : 300
      return { top, bottom: top + height, height, left: 0, right: 300, width: 300 }
    })
    try {
      const { container } = open()
      const box = container.appendChild(document.createElement('div'))
      box.id = 'main-content'
      Object.defineProperty(box, 'scrollTop', { get: () => scrolled, set: to => { scrolled = Math.max(0, to) } })
      await headline(/More than half/)
      for (const start of [100, 0]) {
        scrolled = start
        const before = at()
        press(/^Website/)
        await headline('Website is under Ann')
        expect(at()).toBe(before)
        // At the top there is nothing to scroll back, so the room is kept over the list.
        expect(spare()).toBe(start ? 0 : 40)
        fireEvent.keyDown(document.body, { key: 'Escape' })
        await headline(/More than half/)
        expect([at(), spare()]).toEqual([before, 0])
      }
      // Let go of after going back up, where the words were longer than they are now: nothing
      // is picked out, so no room is left behind.
      press(/^Website/)
      await headline('Website is under Ann')
      grown = 90
      fireEvent.keyDown(document.body, { key: 'Escape' })
      await headline(/More than half/)
      expect(spare()).toBe(0)
    } finally { width.mockRestore(); rect.mockRestore() }
  })
})
