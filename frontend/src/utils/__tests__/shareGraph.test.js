import { describe, it, expect } from 'vitest'
import { buildShareSlice, SHARE_NODE_TYPES } from '../shareGraph'
import { readWaits } from '../waitChains'
import { readWork } from '../whereWork'

const projectPayload = () => ({
  meta: { scope: 'project' },
  identity: { id: 'p1', name: 'Payment Gateway v2' },
  projects: [
    {
      id: 'p1',
      name: 'Payment Gateway v2',
      status: 'active',
      tasks: [
        {
          id: 't1', title: 'Stripe flow', status: 'in_progress', priority: 'high',
          subtasks: [{ id: 't1a', title: 'Read the spec', status: 'done', priority: 'low' }],
          blocked_by: [], blocking: [{ id: 't2', title: 'Webhooks' }],
        },
        {
          id: 't2', title: 'Webhooks', status: 'todo', priority: 'high',
          subtasks: [], blocked_by: [{ id: 't1', title: 'Stripe flow' }], blocking: [],
        },
      ],
      decisions: [
        {
          id: 'd1', name: 'ADR-002', decision_status: 'accepted',
          supersedes: [{ id: 'd2', title: 'ADR-001' }], superseded_by: [], governs: [{ id: 't1', title: 'Stripe flow' }],
        },
        { id: 'd2', name: 'ADR-001', decision_status: 'superseded', supersedes: [], superseded_by: [{ id: 'd1', title: 'ADR-002' }], governs: [] },
      ],
    },
  ],
})

const relTypes = (slice, rel) => slice.edges.filter(e => e.rel_type === rel)

describe('buildShareSlice', () => {
  it('turns what holds what and what waits for what into edges', () => {
    const slice = buildShareSlice(projectPayload())

    expect(slice.nodes.map(n => n.id).sort()).toEqual(['d1', 'd2', 'p1', 't1', 't1a', 't2'])
    // project -> task, task -> subtask, project -> decision
    expect(relTypes(slice, 'contains')).toHaveLength(5)
    // The dependency is stated twice in the payload (blocked_by on one end, blocking on
    // the other); read twice it would be two waits.
    expect(relTypes(slice, 'depends_on')).toEqual([
      expect.objectContaining({ source_id: 't2', target_id: 't1' }),
    ])
    // What a decision replaces or governs is the decision log's to draw, not this slice's.
    expect(new Set(slice.edges.map(e => e.rel_type))).toEqual(new Set(['contains', 'depends_on']))
  })

  it('does not draw the shared project a second time as its own owner', () => {
    // For a project or container share the payload's `identity` block is the shared
    // node restated as a page header, and it carries the *project's* id.
    const slice = buildShareSlice(projectPayload())
    expect(slice.nodes.filter(n => n.type === 'identity')).toHaveLength(0)
    expect(slice.nodes.filter(n => n.id === 'p1')).toHaveLength(1)
  })

  it('gives an identity share its owner, holding every project', () => {
    const slice = buildShareSlice({
      meta: { scope: 'identity' },
      identity: { id: 'i1', name: 'ChungChen', color: '#facc15' },
      projects: [
        { id: 'p1', name: 'One', status: 'active', tasks: [], decisions: [] },
        { id: 'p2', name: 'Two', status: 'active', tasks: [], decisions: [] },
      ],
    })
    expect(slice.nodes.filter(n => n.type === 'identity').map(n => n.id)).toEqual(['i1'])
    // The payload does not say whether a project is filed under the person or only
    // theirs, and a visitor can file nothing, so none is drawn as waiting to be filed.
    expect(relTypes(slice, 'contains').map(e => [e.source_id, e.target_id])).toEqual([['i1', 'p1'], ['i1', 'p2']])
    expect(relTypes(slice, 'owns')).toHaveLength(0)
  })

  it('drops an edge whose far end was not shared', () => {
    const slice = buildShareSlice({
      meta: { scope: 'project' },
      identity: { id: 'p1' },
      projects: [{
        id: 'p1', name: 'One', status: 'active', decisions: [],
        tasks: [{ id: 't1', title: 'A', status: 'todo', blocked_by: [{ id: 'gone', title: 'Elsewhere' }] }],
      }],
    })
    expect(relTypes(slice, 'depends_on')).toHaveLength(0)
  })

  it('hands on what a subtask waits for, and what waits across the edge of the link', () => {
    const slice = buildShareSlice({
      meta: { scope: 'project' },
      identity: { id: 'p1' },
      projects: [{
        id: 'p1', name: 'One', status: 'active', decisions: [],
        tasks: [
          { id: 't1', title: 'A', status: 'todo', blocked_by: [], subtasks: [{ id: 's1', title: 'Step', status: 'todo', blocked_by: [{ id: 't2', title: 'B' }], unshared: { waits_for: [1], waited_by: [] } }] },
          { id: 't2', title: 'B', status: 'todo', blocked_by: [], subtasks: [], unshared: { waits_for: [], waited_by: [2] } },
        ],
      }],
    })
    expect(relTypes(slice, 'depends_on')).toEqual([expect.objectContaining({ source_id: 's1', target_id: 't2' })])
    const of = id => slice.nodes.find(n => n.id === id).unshared
    expect([of('t1'), of('s1').waits_for, of('t2').waited_by]).toEqual([undefined, [1], [2]])
  })

  it('leaves out a project the payload marks inactive', () => {
    const slice = buildShareSlice({
      meta: { scope: 'identity' },
      identity: { id: 'i1', name: 'X' },
      projects: [{ id: 'p1', name: 'Archived', status: 'archived', tasks: [], decisions: [] }],
    })
    expect(slice.nodes.map(n => n.id)).toEqual(['i1'])
  })
})

describe('the slice is read by the Hierarchy page\'s own readers', () => {
  const TYPES = new Map(SHARE_NODE_TYPES.map(type => [type.key, type]))
  const NOW = new Date('2026-12-01T12:00:00Z')

  it('counts a task and what is under it once, as the owner\'s page does', () => {
    const work = readWork(buildShareSlice(projectPayload()), TYPES, { now: NOW })
    const row = work.rows.find(r => r.id === 'p1')
    // Two unfinished tasks; the finished subtask is part of its parent (ADR-0183).
    expect(row.tasks.map(task => task.id).sort()).toEqual(['t1', 't2'])
    expect(row.decisions).toBe(2)
  })

  it('reads a wait from the one end the payload is taken from', () => {
    const waits = readWaits(buildShareSlice(projectPayload()), TYPES, { now: NOW })
    expect([...waits.tasks.keys()].sort()).toEqual(['t1', 't2'])
    expect([...waits.after('t1')]).toEqual(['t2'])
  })
})
