import { render, screen } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router'
import ChildContainersPanel from '../ChildContainersPanel'

const mocks = vi.hoisted(() => ({
  useQuery: vi.fn(),
  getContainerSubtree: vi.fn(),
  getNodeTypes: vi.fn(),
}))

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    // Keys pass through with their interpolation values appended so a test can
    // assert on the *numbers* without pinning English copy.
    t: (key, vars) => (vars ? `${key}:${JSON.stringify(vars)}` : key),
  }),
}))

vi.mock('@tanstack/react-query', () => ({
  useQuery: (...args) => mocks.useQuery(...args),
}))

vi.mock('../../api/client', () => ({
  getContainerSubtree: mocks.getContainerSubtree,
  getNodeTypes: mocks.getNodeTypes,
}))

const NODE_TYPES = [
  { key: 'project', label: 'Project', color: '#818cf8', is_builtin: true, roles: ['container'] },
  { key: 'area', label: 'Area', color: '#34d399', is_builtin: false, roles: ['container'] },
  { key: 'goal', label: 'Goal', color: '#34d399', is_builtin: true, roles: ['container'] },
]

function mockQueries(subtree) {
  mocks.useQuery.mockImplementation(({ queryKey }) => {
    if (queryKey[0] === 'container-subtree') return { data: subtree }
    if (queryKey[0] === 'node-types') return { data: NODE_TYPES }
    return { data: undefined }
  })
}

const renderPanel = () =>
  render(
    <MemoryRouter>
      <ChildContainersPanel nodeId="top" />
    </MemoryRouter>
  )

describe('ChildContainersPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('renders nothing when the container has no containers below it', () => {
    mockQueries({ id: 'top', children: [], total_tasks: 4, direct_task_count: 4 })
    const { container } = renderPanel()
    expect(container).toBeEmptyDOMElement()
  })

  it('renders nothing while the subtree is still loading', () => {
    mockQueries(undefined)
    const { container } = renderPanel()
    expect(container).toBeEmptyDOMElement()
  })

  it('lists each child container with the rollup the server computed', () => {
    mockQueries({
      id: 'top',
      children: [
        { id: 'p1', type: 'project', title: 'Inner', total_tasks: 8, done_tasks: 3, progress: 37.5, child_container_count: 0, late: 2, failed: 1 },
        { id: 'a1', type: 'area', title: 'Deep area', total_tasks: 2, done_tasks: 2, progress: 100, child_container_count: 2, late: 0, failed: 0 },
      ],
    })
    renderPanel()

    expect(screen.getByText('Inner')).toBeInTheDocument()
    // The numbers on screen are the server's, not a re-derivation from visible tasks.
    expect(screen.getByText('overview.doneOf:{"done":3,"total":8}', { exact: false })).toBeInTheDocument()
    expect(screen.getByText('overview.doneOf:{"done":2,"total":2}', { exact: false })).toBeInTheDocument()
    // Only the child that has containers of its own says so.
    expect(screen.getAllByText(/containers\.deeper/)).toHaveLength(1)
    expect(screen.getByText(/containers\.deeper:\{"count":2\}/)).toBeInTheDocument()
    // A user-defined level goes by its own label; a kind the product ships is said in
    // the reader's language, as the Hierarchy page says it.
    expect(screen.getByText(/^Area/)).toBeInTheDocument()
    expect(screen.getByText('hierarchy.kind.project')).toBeInTheDocument()
  })

  it('says what is late and failed in words, and nothing where there is none (ADR-0193)', () => {
    mockQueries({
      id: 'top',
      children: [
        { id: 'p1', type: 'project', title: 'Inner', total_tasks: 8, done_tasks: 3, child_container_count: 0, late: 2, failed: 1 },
        { id: 'p2', type: 'project', title: 'Calm', total_tasks: 4, done_tasks: 1, child_container_count: 0, late: 0, failed: 0 },
        { id: 'p3', type: 'project', title: 'Bare', total_tasks: 0, done_tasks: 0, child_container_count: 0, late: 0, failed: 0 },
      ],
    })
    renderPanel()

    // The column heads are for the eye only, so each number carries its own word: read
    // aloud, a bare "2 1" would not say which is late and which failed.
    const inner = screen.getByText('Inner').closest('a')
    expect(inner).toHaveTextContent('2 overview.lateWord')
    expect(inner).toHaveTextContent('1 overview.failedWord')
    expect(inner).toHaveTextContent('overview.doneWord')
    const calm = screen.getByText('Calm').closest('a')
    expect(calm).not.toHaveTextContent('overview.lateWord')
    expect(calm).not.toHaveTextContent('overview.failedWord')
    // Nothing to count is said, not drawn as 0 of 0.
    expect(screen.getByText('Bare').closest('a')).toHaveTextContent('scene.noTasks')
  })

  it('links every child to the page that type opens on', () => {
    mockQueries({
      id: 'top',
      children: [
        { id: 'p1', type: 'project', title: 'A project', total_tasks: 0, done_tasks: 0, progress: 0, child_container_count: 0 },
        { id: 'a1', type: 'area', title: 'An area', total_tasks: 0, done_tasks: 0, progress: 0, child_container_count: 0 },
        { id: 'g1', type: 'goal', title: 'A goal', total_tasks: 0, done_tasks: 0, progress: 0, child_container_count: 0 },
      ],
    })
    renderPanel()

    expect(screen.getByText('A project').closest('a')).toHaveAttribute('href', '/projects/p1')
    expect(screen.getByText('An area').closest('a')).toHaveAttribute('href', '/c/a1')
    // A goal carries the container role, so it opens as itself (ADR-0156). It used to
    // link to `/goals` — the list of every goal — which is a page about all of them and
    // therefore not a page about the one that was clicked.
    expect(screen.getByText('A goal').closest('a')).toHaveAttribute('href', '/c/g1')
  })
})
