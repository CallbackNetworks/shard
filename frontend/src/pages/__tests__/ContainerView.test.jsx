import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (k, opts) => (opts && 'n' in opts ? `${k}:${opts.n}` : k),
    i18n: { language: 'en', changeLanguage: vi.fn() },
  }),
}))

vi.mock('react-router', async (importOriginal) => {
  const mod = await importOriginal()
  return { ...mod, useParams: () => ({ id: 'c1' }) }
})

const mockUseQuery = vi.fn()
const mockUseMutation = vi.fn()
vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args) => mockUseQuery(...args),
  useMutation: (...args) => mockUseMutation(...args),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}))

vi.mock('../../api/client', () => ({
  getNode: vi.fn(), getNodeTypes: vi.fn(), getContainedTasks: vi.fn(), getContainerSubtree: vi.fn(),
  updateNode: vi.fn(), deleteNode: vi.fn(),
  // Read by the shared relations panel this page mounts on request (ADR-0155).
  getEdgeTypes: vi.fn(), getNodeEdges: vi.fn(), getGraphMap: vi.fn(),
  getRelationOptions: vi.fn(), attachNodeEdge: vi.fn(), detachNodeEdge: vi.fn(),
  getNodes: vi.fn(), getAncestry: vi.fn(),
}))

// The dnd-based board is not under test here; replace it with a probe.
vi.mock('../../components/BoardView', () => ({
  default: ({ tasks, onUpdate }) => (
    <div data-testid="board-view">
      {tasks.map(x => (
        <button key={x.id} onClick={() => onUpdate(x.id, { status: 'done' })}>move {x.title}</button>
      ))}
    </div>
  ),
}))
vi.mock('../../components/NodeShareFacet', () => ({ default: () => <div data-testid="share-panel" /> }))
vi.mock('../../components/NodeRelationsPanel', () => ({ default: () => <div data-testid="relations-panel" /> }))

import ContainerView from '../ContainerView'

const node = { id: 'c1', type: 'topic', title: 'Research' }
const nodeTypes = [{ key: 'topic', label: 'Topic', roles: ['container', 'shareable'], color: '#f59e0b' }]
const tasks = [
  { id: 't1', title: 'With project', status: 'todo', project_id: 'pA' },
  { id: 't2', title: 'Unfiled task', status: 'failed', project_id: null },
  { id: 't3', title: 'A step of it', status: 'todo', project_id: null, parent_id: 't1' },
]
const child = { id: 'p1', type: 'topic', title: 'Below', total_tasks: 4, done_tasks: 1, late: 1, failed: 0, in_progress: 0, child_container_count: 0 }
const rollup = (over = {}) => ({
  id: 'c1', total_tasks: 6, done_tasks: 1, direct_task_count: 2, late: 1, failed: 1, in_progress: 2, children: [child], ...over,
})

const last = {}

function setup({ taskList = tasks, subtree = rollup(), failed = false, path = '/c/c1' } = {}) {
  mockUseQuery.mockImplementation(({ queryKey }) => {
    if (queryKey[0] === 'node') return { data: node, isLoading: false, isError: false }
    if (queryKey[0] === 'contained-tasks') return { data: taskList, isSuccess: !failed, isError: failed }
    if (queryKey[0] === 'container-subtree') return { data: failed ? undefined : subtree, isError: failed }
    if (queryKey[0] === 'node-types') return { data: nodeTypes }
    return { data: [] }
  })
  mockUseMutation.mockImplementation(({ mutationFn, onSuccess }) => ({
    mutate: vi.fn((arg) => { last.arg = arg; last.fn = mutationFn; if (onSuccess) onSuccess(undefined, arg) }),
    isPending: false,
  }))
  return render(<MemoryRouter initialEntries={[path]}><ContainerView /></MemoryRouter>)
}

beforeEach(() => { vi.clearAllMocks(); last.arg = null })

describe('ContainerView', () => {
  it('opens with its kind, its name and how everything in it stands', () => {
    setup()
    // Named as the heading specifically: the breadcrumb above it ends at this same
    // node (ADR-0156), so the title is on screen twice on purpose.
    expect(screen.getByRole('heading', { name: 'Research' })).toBeInTheDocument()
    expect(screen.getAllByText('Topic').length).toBeGreaterThan(0)
    // The server's rollup of the whole subtree (ADR-0065), never counted from the rows.
    const sentence = screen.getByText('scene.late').closest('p')
    expect(sentence).toHaveTextContent('scene.failed')
    expect(sentence).toHaveTextContent('scene.moving')
    expect(sentence).toHaveTextContent('scene.doneOf')
  })

  it('says nothing twice when one container inside is all there is', () => {
    setup({ taskList: [], subtree: rollup({ direct_task_count: 0 }) })
    // Its row carries done, late and failed; a sentence above would repeat them, and one
    // that left them out would read as nothing wrong.
    expect(screen.queryByText('scene.doneOf')).not.toBeInTheDocument()
    expect(screen.getByText('Below')).toBeInTheDocument()
  })

  it('lists the tasks filed here most pressing first, a subtask counted on its parent', () => {
    setup()
    const rows = screen.getAllByRole('link').filter(a => a.hasAttribute('data-focus-id'))
    expect(rows.map(a => a.getAttribute('data-focus-id'))).toEqual(['t2', 't1'])
    expect(rows[0]).toHaveTextContent('failed')
    // What is under it is said on its row, since it has no row of its own (ADR-0183).
    expect(rows[1]).toHaveTextContent('overview.subs.open')
    // A task in a project opens there; one filed here alone opens as itself.
    expect(rows[1]).toHaveAttribute('href', '/projects/pA?focus=t1')
    expect(rows[0]).toHaveAttribute('href', '/n/t2')
  })

  it('shows no task section when nothing is filed here directly', () => {
    setup({ taskList: [], subtree: rollup({ direct_task_count: 0, children: [child, { ...child, id: 'p2', title: 'Other' }] }) })
    expect(screen.queryByText('containerView.here')).not.toBeInTheDocument()
    expect(screen.queryByText('containerView.view.board')).not.toBeInTheDocument()
  })

  it('switches to the board, which writes a task as the node it is', () => {
    setup()
    expect(screen.queryByTestId('board-view')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('containerView.view.board'))
    fireEvent.click(screen.getByText('move Unfiled task'))
    // In a project or not: the old table dropped this one without a word.
    expect(last.arg).toEqual({ taskId: 't2', data: { status: 'done' } })
  })

  it('narrows the list by title and says when nothing matches', () => {
    setup()
    fireEvent.change(screen.getByLabelText('containerView.searchPlaceholder'), { target: { value: 'zzz' } })
    expect(screen.getByText('containerView.noMatch')).toBeInTheDocument()
  })

  it('opens sharing and relations only when asked', () => {
    setup()
    expect(screen.queryByTestId('share-panel')).not.toBeInTheDocument()
    expect(screen.queryByTestId('relations-panel')).not.toBeInTheDocument()
    const share = screen.getByRole('button', { name: 'project.share' })
    fireEvent.click(share)
    expect(share).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByTestId('share-panel')).toBeInTheDocument()
    // One at a time: the other one takes its place.
    fireEvent.click(screen.getByRole('button', { name: 'project.relations' }))
    expect(screen.queryByTestId('share-panel')).not.toBeInTheDocument()
    expect(screen.getByTestId('relations-panel')).toBeInTheDocument()
  })

  it('says an empty container is empty, once, and how to file something', () => {
    setup({ taskList: [], subtree: rollup({ total_tasks: 0, done_tasks: 0, direct_task_count: 0, late: 0, failed: 0, in_progress: 0, children: [] }) })
    expect(screen.getByText('containerView.empty')).toBeInTheDocument()
    expect(screen.queryByText('scene.noTasks')).not.toBeInTheDocument()
    fireEvent.click(screen.getByText('containerView.openRelations'))
    // The panel opens above the button, so focus goes up with it.
    expect(screen.getByTestId('relations-panel').parentElement).toHaveFocus()
  })

  it('does not call a container empty when its contents did not load', () => {
    setup({ taskList: [], failed: true })
    expect(screen.getByRole('status')).toHaveTextContent('containerView.error')
    expect(screen.queryByText('containerView.empty')).not.toBeInTheDocument()
  })
})
