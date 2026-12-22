import { render, screen, fireEvent } from '@testing-library/react'
import { describe, expect, it, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key, params) => params?.count !== undefined ? `${key}:${params.count}` : key,
    i18n: { language: 'en' },
  }),
}))

vi.mock('../../hooks/useBreakpoint', () => ({
  default: () => 'desktop',
}))

vi.mock('../../hooks/useFocusTrap', () => ({
  default: () => ({ current: null }),
}))

const mockUseQuery = vi.fn()
const mutate = vi.fn()
const invalidateQueries = vi.fn()

vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args) => mockUseQuery(...args),
  useMutation: (options) => ({ mutate: (payload) => { mutate(payload); options?.onSuccess?.() } }),
  useQueryClient: () => ({ invalidateQueries }),
}))

vi.mock('../../api/client', () => ({
  getDecisions: vi.fn(),
  getProjects: vi.fn(),
  getAncestry: vi.fn(),
  getNodeTypes: vi.fn(),
  getNodes: vi.fn(),
  getDecisionsGoverning: vi.fn(),
  createDecision: vi.fn(),
  updateDecision: vi.fn(),
  deleteDecision: vi.fn(),
  exportDecision: vi.fn(),
  supersedeDecision: vi.fn(),
  unsupersedeDecision: vi.fn(),
  linkDecisionToWork: vi.fn(),
  unlinkDecisionFromWork: vi.fn(),
  linkDecisionRelation: vi.fn(),
  unlinkDecisionRelation: vi.fn(),
}))

import Decisions from '../Decisions'

const projects = [
  { id: 'p1', name: 'Project One' },
]

const decisions = [
  { id: 'd1', project_id: 'p1', name: 'Pending layout', description: 'Pending desc', decision_status: 'proposed', source: 'manual' },
  { id: 'd2', project_id: 'p1', name: 'Accepted API', description: 'Accepted desc', decision_status: 'accepted', source: 'ai',
    supersedes: [{ id: 'd3', type: 'decision', title: 'Old API' }],
    required_by: [{ id: 'd4', type: 'decision', title: 'Rejected cache' }],
    governs: [{ id: 't1', type: 'task', title: 'Rewrite the client' }] },
  { id: 'd3', project_id: 'p1', name: 'Old API', description: 'Old desc', decision_status: 'superseded', source: 'manual',
    superseded_by: [{ id: 'd2', type: 'decision', title: 'Accepted API' }] },
  { id: 'd4', project_id: 'p1', name: 'Rejected cache', description: 'Rejected desc', decision_status: 'deprecated', source: 'manual',
    requires: [{ id: 'd2', type: 'decision', title: 'Accepted API' }],
    conflicts_with: [{ id: 'd1', type: 'decision', title: 'Pending layout' }] },
]

function setup(rows = decisions) {
  mockUseQuery.mockImplementation(({ queryKey }) => {
    if (queryKey[0] === 'decisions') return { data: rows, isLoading: false }
    if (queryKey[0] === 'projects') return { data: projects, isLoading: false }
    return { data: [], isLoading: false }
  })

  return render(
    <MemoryRouter>
      <Decisions />
    </MemoryRouter>
  )
}

const clickText = (text) => fireEvent.click(screen.getByText(text).closest('button'))
// The page and the open modal both list decisions, so a bare text query matches twice.
const modal = () => document.querySelector('.kt-modal')
const tab = (key) => fireEvent.click(screen.getByText(`decisions.${key}`, { exact: false, selector: 'button' }))
const row = (id) => document.getElementById(`decision-${id}`)
const open = (id) => fireEvent.click(row(id).querySelector('button'))
const names = () => [...document.querySelectorAll('article')].map(a => a.querySelector('button').textContent)

describe('Decisions', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    window.confirm = vi.fn(() => true)
  })

  it('asks one open question, and lists what has been settled', () => {
    setup()
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Pending layout')
    expect(screen.getByText('decisions.waiting:1')).toBeTruthy()
    expect(names()).toEqual(expect.arrayContaining(['Accepted API', 'Old API', 'Rejected cache']))
    // A question that is still open is not part of the history.
    expect(names()).not.toContain('Pending layout')
  })

  it('accepts a proposed decision', () => {
    setup()
    clickText('decisions.accept')
    expect(mutate).toHaveBeenCalledWith({ id: 'd1', data: { decision_status: 'accepted' } })
  })

  it('rejecting deprecates the record instead of deleting it', () => {
    // A decision that was considered and turned down is still something that was
    // decided; the old Reject button called delete and the history went with it.
    setup()
    clickText('decisions.reject')
    expect(mutate).toHaveBeenCalledWith({ id: 'd1', data: { decision_status: 'deprecated' } })
  })

  it('"later" moves to the next question and writes nothing', () => {
    setup([...decisions, { id: 'd9', project_id: 'p1', name: 'Second question', decision_status: 'proposed', created_at: '2020-01-01T00:00:00Z' }])
    const first = screen.getByRole('heading', { level: 1 }).textContent
    clickText('decisions.later')
    expect(screen.getByRole('heading', { level: 1 }).textContent).not.toBe(first)
    expect(mutate).not.toHaveBeenCalled()
  })

  it('gives every status a way out, not just proposed', () => {
    // Accept/reject were the only status controls, so an accepted decision could never
    // be deprecated and a rejected one could never be reconsidered: the record was
    // writable exactly once and then frozen by its own outcome.
    setup()
    open('d2')
    clickText('decisions.deprecate')
    expect(mutate).toHaveBeenCalledWith({ id: 'd2', data: { decision_status: 'deprecated' } })

    mutate.mockClear()
    open('d4')
    clickText('decisions.reopen')
    expect(mutate).toHaveBeenCalledWith({ id: 'd4', data: { decision_status: 'proposed' } })
  })

  it('offers no status button for a superseded record', () => {
    // `superseded` is a consequence of the supersession edge. A button setting it, or
    // clearing it, would leave the status and the edge saying opposite things.
    setup()
    open('d3')
    for (const word of ['accept', 'reopen', 'deprecate']) expect(row('d3').textContent).not.toContain(`decisions.${word}`)
  })

  it('draws a line from a decision to the one it replaced, and stands it above', () => {
    setup()
    expect(names().indexOf('Accepted API')).toBeLessThan(names().indexOf('Old API'))
    expect(document.querySelectorAll('path[pathLength]')).toHaveLength(1)
    // Said in words too: the far end of a long line is off the screen.
    expect(row('d2').textContent).toContain('decisions.replacedWord Old API')
    expect(row('d3').textContent).toContain('decisions.now Accepted API')
  })

  it('withdraws a supersession from the record that owns it', () => {
    setup()
    open('d2')
    fireEvent.click(screen.getByTitle('decisions.unsupersede'))
    expect(mutate).toHaveBeenCalledWith({ id: 'd2', supersededId: 'd3' })
  })

  it('sets real chains apart from single records', () => {
    setup()
    tab('tabReplaced')
    // The chain with its head, and the one that was dropped with nothing after it.
    expect(names()).toEqual(expect.arrayContaining(['Accepted API', 'Old API', 'Rejected cache']))
    expect(row('d4').textContent).toContain('decisions.dropped')
  })

  it('says so when a record claims a replacement nothing names', () => {
    setup([{ id: 'u1', project_id: 'p1', name: 'Orphan', decision_status: 'superseded' }])
    expect(row('u1').textContent).toContain('decisions.unbackedShort')
  })

  it('reads one record at a time, in place', () => {
    setup()
    expect(screen.queryByText('Accepted desc')).toBeNull()
    open('d2')
    expect(screen.getByText('Accepted desc')).toBeTruthy()
    open('d3')
    expect(screen.queryByText('Accepted desc')).toBeNull()
  })

  it('draws what each decision governs, and can unlink it', () => {
    setup()
    open('d2')
    expect(screen.getByText('decisions.governs:1')).toBeTruthy()
    expect(screen.getByText('Rewrite the client')).toBeTruthy()
    fireEvent.click(screen.getByLabelText('decisions.ungovern'))
    expect(mutate).toHaveBeenCalledWith({ id: 'd2', nodeId: 't1' })
  })

  it('opens a picker that links a decision to work', () => {
    // `linkDecisionToWork` shipped with ADR-0118 and had zero callers: a decision could
    // be read as governing work and connected to it by nothing in the UI.
    setup()
    open('d2')
    clickText('decisions.governAction')
    expect(screen.getByText('decisions.governHint')).toBeTruthy()
  })

  it('links every record into the node explorer', () => {
    // ADR-0114 draws a node's relations on /n/{id}; the decisions page had no way there.
    setup()
    open('d2')
    fireEvent.click(screen.getByLabelText('more'))
    expect(screen.getByText('decisions.openNode').closest('a').getAttribute('href')).toBe('/n/d2')
  })

  it('narrows by free text, counts included, and keeps a chain whole', () => {
    // A count beside a list it does not describe is the disagreement ADR-0068 exists to
    // prevent. Half a chain would be a line running to a row that is not there.
    setup()
    const box = screen.getByLabelText('decisions.searchPlaceholder')
    fireEvent.change(box, { target: { value: 'Rejected' } })
    expect(names()).toEqual(['Rejected cache'])
    expect(screen.getByText('decisions.tabHistory', { exact: false, selector: 'button' }).textContent).toContain('1')
    fireEvent.change(box, { target: { value: 'Old API' } })
    expect(names()).toEqual(['Accepted API', 'Old API'])
  })

  it('does not call a filtered-out list empty', () => {
    setup()
    fireEvent.change(screen.getByLabelText('decisions.searchPlaceholder'), { target: { value: 'zzzz no match' } })
    expect(screen.getByText('decisions.noMatch')).toBeTruthy()
    expect(screen.queryByText('decisions.empty')).toBeNull()
  })

  it('keeps a decision nothing contains on screen', () => {
    // An unfiled decision is a real state of the graph, not a reason to drop a record.
    setup(decisions.map(d => ({ ...d, project_id: null })))
    expect(screen.getAllByText('decisions.unfiledGroup').length).toBe(3)
  })

  it('draws a premise and a contradiction, and can cut either', () => {
    // ADR-0127. Production ran with 103 records and three non-containment edges: the two
    // relations a decision most often actually has did not exist.
    setup()
    open('d2')
    expect(screen.getByText('decisions.requiredByName')).toBeTruthy()
    open('d4')
    expect(screen.getByText('decisions.requiresName')).toBeTruthy()
    fireEvent.click(screen.getByTitle('decisions.unrequire'))
    expect(mutate).toHaveBeenCalledWith({ id: 'd4', otherId: 'd2', relType: 'requires' })

    mutate.mockClear()
    fireEvent.click(screen.getByTitle('decisions.unconflict'))
    expect(mutate).toHaveBeenCalledWith({ id: 'd4', otherId: 'd1', relType: 'conflicts_with' })
  })

  it('offers a cross-project candidate for a premise and refuses it for a supersession', () => {
    // `supersedes` stays inside one project (ADR-0118); `requires` and `conflicts_with`
    // reach across, because an organization-level premise for a project-level decision is
    // the interesting case and nothing in the declaration forbids it.
    const rows = [...decisions, { id: 'x1', project_id: 'p2', name: 'Elsewhere decision', decision_status: 'accepted', source: 'manual' }]
    const { unmount } = setup(rows)
    open('d2')
    fireEvent.click(screen.getByLabelText('more'))
    fireEvent.click(screen.getByText('decisions.requiresAction'))
    expect(modal().textContent).toContain('Elsewhere decision')
    unmount()

    setup(rows)
    open('d2')
    clickText('decisions.supersedeAction')
    expect(modal().textContent).not.toContain('Elsewhere decision')
  })

  it('creates the edge through the generic surface, not a relation-specific endpoint', () => {
    setup()
    open('d2')
    fireEvent.click(screen.getByLabelText('more'))
    fireEvent.click(screen.getByText('decisions.conflictsAction'))
    const option = [...modal().querySelectorAll('button')].find(b => b.textContent.includes('Pending layout'))
    fireEvent.click(option)
    expect(mutate).toHaveBeenCalledWith({ id: 'd2', otherId: 'd1', relType: 'conflicts_with' })
  })

  it('uses one picker for all three decision-to-decision relations', () => {
    // Three modals listing the same rows and differing only in their heading is three
    // places to fix when the list needs a search box — which it did at a hundred records.
    setup()
    open('d2')
    clickText('decisions.supersedeAction')
    expect(modal().querySelector('input[aria-label="decisions.searchPlaceholder"]')).toBeTruthy()
    expect(modal().textContent).toContain('decisions.supersedeHint')
  })

  it('switches to the graph and draws only what has relations', () => {
    // ADR-0128. Unconnected records are counted rather than silently dropped.
    setup()
    tab('tabRelations')
    expect(screen.getByText('decisions.graph.governs')).toBeTruthy()
    expect(screen.queryByTitle('Pending layout')).toBeNull()
    expect(screen.getByTitle('Accepted API')).toBeTruthy()
    expect(screen.getByText('decisions.graph.showUnconnected:1')).toBeTruthy()
  })

  it('selecting a graph node gives you the record its own controls', () => {
    // A graph you cannot act on is a picture. Selecting draws the same card a row
    // opens to, so the relation writes are the ones that already exist.
    setup()
    tab('tabRelations')
    fireEvent.click(screen.getByTitle('Accepted API'))
    clickText('decisions.deprecate')
    expect(mutate).toHaveBeenCalledWith({ id: 'd2', data: { decision_status: 'deprecated' } })
  })
})
