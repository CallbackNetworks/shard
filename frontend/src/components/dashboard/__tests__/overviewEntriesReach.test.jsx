import { render, screen, fireEvent } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter } from 'react-router'

/**
 * The Overview's entries reach what they name (ADR-0147).
 *
 * The defect this guards was never one broken link — it was that most of the page
 * had no links at all, and nothing failed, because un-clickable text is not an
 * error. So the assertion is the *rule*: an entry that names a record is an
 * activatable element whose activation goes to that record. A twelfth panel added
 * with plain <div> rows has to fail here, which is why every panel on the page is
 * exercised rather than a representative one.
 */

const navigate = vi.fn()
vi.mock('react-router', async () => {
  const actual = await vi.importActual('react-router')
  return { ...actual, useNavigate: () => navigate }
})

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (k, o) => (o?.label ? `${k}:${o.label}` : k), i18n: { language: 'en' } }),
}))

// The node-type registry decides where a non-task subject opens. Mocked at the hook
// rather than at the query so the test does not depend on React Query's cache being
// warm — the map is the input this page's routing actually reads.
vi.mock('../../../hooks/useNodeTypeMap', () => ({
  useNodeTypeMap: () => new Map([
    ['project', { key: 'project', roles: ['container'] }],
    ['task', { key: 'task', roles: ['task'] }],
    ['goal', { key: 'goal', roles: [] }],
    ['decision', { key: 'decision', roles: [] }],
  ]),
  default: () => new Map(),
}))

import DueSoonPanel from '../DueSoonPanel'
import { Briefing, LiveSignals } from '../CommandPanels'
import OverviewScene from '../../overview/OverviewScene'
import { deriveCommandCenter } from '../../../utils/commandCenter'

const soon = new Date(Date.now() + 2 * 86400000).toISOString()
const past = new Date(Date.now() - 3 * 86400000).toISOString()

const projects = [
  {
    id: 'p1',
    name: 'Alpha',
    status: 'active',
    tasks: [
      { id: 't-late', title: 'Late task', status: 'todo', priority: 'high', due_date: past },
      { id: 't-soon', title: 'Soon task', status: 'todo', priority: 'medium', due_date: soon },
      { id: 't-run', title: 'Running task', status: 'in_progress', priority: 'medium' },
    ],
  },
]

const activities = [
  { id: 'a1', action: 'task.status_changed', detail: 'Late task moved', created_at: new Date().toISOString(), project_id: 'p1', task_id: 't-late', node_type: 'task' },
  { id: 'a2', action: 'system.boot', detail: 'System ready', created_at: new Date().toISOString(), project_id: null, task_id: null, node_type: null },
]
const goals = [{ id: 'g1', title: 'Ship it', status: 'active', type: 'goal' }]
const decisions = [{ id: 'd1', name: 'Use Postgres', decision_status: 'proposed', type: 'decision' }]

const scene = (list = projects) => <OverviewScene projects={list} command={deriveCommandCenter(list, activities, goals, decisions)} />
const wrap = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)
const clickText = (text) => fireEvent.click(screen.getByText(text).closest('button'))
// Rows are links now (ADR-0174), so the assertion is the href they carry — which is
// also what a new-tab open or a copied link would use.
const hrefOf = (text) => screen.getByText(text).closest('a')?.getAttribute('href') ?? null

beforeEach(() => navigate.mockClear())

describe('a task entry opens the task, not just its project', () => {
  it('Due Soon', () => {
    wrap(<DueSoonPanel projects={projects} />)
    clickText('Soon task')
    // The project page alone was the old behaviour: it lands you on a board of
    // forty cards with no indication which one you asked about.
    expect(navigate).toHaveBeenCalledWith('/projects/p1?focus=t-soon')
  })

  it('the one large statement', () => {
    wrap(scene())
    expect(hrefOf('Late task')).toBe('/projects/p1?focus=t-late')
  })

  it('the rows waiting beside it, which are links even though a click brings them up', () => {
    wrap(scene())
    expect(hrefOf('Soon task')).toBe('/projects/p1?focus=t-soon')
    fireEvent.click(screen.getByText('Soon task'))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Soon task')
    expect(hrefOf('Late task')).toBe('/projects/p1?focus=t-late')
  })
})

describe('the numbers are ways to see the work they count', () => {
  // ADR-0173: each target is a slice that applies the predicate its count was made
  // with, so the list a number opens is the list it counted.
  it('every count leads to its own slice', () => {
    wrap(scene([{ ...projects[0], tasks: [...projects[0].tasks, { id: 't-bad', title: 'Broken', status: 'failed' }] }]))
    expect(hrefOf('scene.late')).toBe('/?tab=tasks&only=overdue')
    expect(hrefOf('scene.failed')).toBe('/?tab=tasks&only=failed')
    expect(hrefOf('scene.dueWeek')).toBe('/?tab=tasks&only=due_week')
  })

  it('says so in words when there is nothing to do', () => {
    wrap(scene([{ id: 'p1', name: 'Alpha', status: 'active', tasks: [] }]))
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('scene.clear')
  })
})

describe('the briefing and the feed reach their subjects', () => {
  const ops = () => {
    const command = deriveCommandCenter(projects, activities, goals, decisions)
    return wrap(<><Briefing command={command} /><LiveSignals command={command} /></>)
  }

  it('an activity row opens what it happened to', () => {
    ops()
    expect(hrefOf('Late task moved')).toBe('/projects/p1?focus=t-late')
  })

  // The other half of the rule: a row naming nothing reachable must stay a plain
  // row. A link that goes nowhere is worse than text.
  it('an activity row naming nothing stays un-clickable', () => {
    ops()
    expect(hrefOf('System ready')).toBeNull()
  })

  it('a goal opens its node page', () => {
    ops()
    expect(hrefOf('Ship it')).toBe('/n/g1')
  })

  it('a decision opens its node page', () => {
    ops()
    expect(hrefOf('Use Postgres')).toBe('/n/d1')
  })
})
