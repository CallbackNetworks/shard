import { render, screen, fireEvent, within } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ShareDecisions from '../ShareDecisions'

const ref = (id, title) => ({ id, title })

function projects(decisions, { name = 'Shard', id = 'p1' } = {}) {
  return [{ id, name, decisions }]
}

describe('ShareDecisions', () => {
  it('renders nothing when the share carries no decisions', () => {
    const { container } = render(<ShareDecisions projects={projects([])} />)
    expect(container.firstChild).toBeNull()
  })

  it('states a decision and its status', () => {
    const { container } = render(<ShareDecisions projects={projects([
      { id: 'd1', name: 'Use PostgreSQL', decision_status: 'accepted', description: 'Because locks.' },
    ])} />)
    const card = within(container.querySelector('#share-decision-d1'))
    expect(card.getByText('Use PostgreSQL')).toBeTruthy()
    expect(card.getByText('accepted')).toBeTruthy()
    expect(screen.getByText('Because locks.')).toBeTruthy()
  })

  it('nests a replaced decision under the one that replaced it', () => {
    // The same lineage rule the owner's page uses (ADR-0118), so a visitor reading an old
    // record can see it is old — the status word alone never said by what.
    const { container } = render(<ShareDecisions projects={projects([
      { id: 'new', name: 'Use PostgreSQL', decision_status: 'accepted', supersedes: [ref('old', 'Use MySQL')] },
      { id: 'old', name: 'Use MySQL', decision_status: 'superseded', superseded_by: [ref('new', 'Use PostgreSQL')] },
    ])} />)
    expect(screen.getByText('replaced by the decision above')).toBeTruthy()
    const depths = [...container.querySelectorAll('[data-depth]')].map(e => e.getAttribute('data-depth'))
    expect(depths).toEqual(['0', '1'])
  })

  it('names the work a decision governs', () => {
    const { container } = render(<ShareDecisions projects={projects([
      { id: 'd1', name: 'Use PostgreSQL', decision_status: 'accepted', governs: [ref('t1', 'Migrate the schema')] },
    ])} />)
    const card = within(container.querySelector('#share-decision-d1'))
    // Counted on the closed card, named once it is opened.
    fireEvent.click(card.getByText('Use PostgreSQL'))
    expect(card.getByText('Migrate the schema')).toBeTruthy()
  })

  it('expands a long record on click rather than truncating it forever', () => {
    const body = 'x'.repeat(400)
    render(<ShareDecisions projects={projects([
      { id: 'd1', name: 'Long one', decision_status: 'accepted', description: body },
    ])} />)
    expect(screen.queryByText(body)).toBeNull()
    fireEvent.click(screen.getByText('Long one'))
    expect(screen.getByText(body)).toBeTruthy()
  })

  it('does not draw projects: no per-project rows or headings', () => {
    render(<ShareDecisions projects={[
      { id: 'p1', name: 'Shard', decisions: [{ id: 'd1', name: 'A', decision_status: 'accepted' }] },
      { id: 'p2', name: 'Relay', decisions: [{ id: 'd2', name: 'B', decision_status: 'accepted' }] },
    ]} />)
    expect(screen.queryByText('Shard', { exact: false })).toBeNull()
    expect(screen.queryByText('Relay', { exact: false })).toBeNull()
    expect(screen.getByText('A')).toBeTruthy()
    expect(screen.getByText('B')).toBeTruthy()
  })

  it('shows a one-line summary, skipping Markdown headings, until opened', () => {
    render(<ShareDecisions projects={projects([
      { id: 'd1', name: 'ADR', decision_status: 'accepted', description: '## Context\nPages drifted.\n\n## Decision\nOne style.' },
    ])} />)
    expect(screen.getByText('Pages drifted.')).toBeTruthy()
    expect(screen.queryByText('One style.')).toBeNull()
    fireEvent.click(screen.getByText('ADR'))
    expect(screen.getByText('Decision')).toBeTruthy()
    expect(screen.getByText('One style.')).toBeTruthy()
  })

  it('filters the list by a status picked in the ledger', () => {
    render(<ShareDecisions projects={projects([
      { id: 'd1', name: 'Held', decision_status: 'accepted' },
      { id: 'd2', name: 'Open', decision_status: 'proposed' },
    ])} />)
    fireEvent.click(screen.getByRole('button', { name: /^1\s*proposed$/ }))
    expect(screen.queryByText('Held')).toBeNull()
    expect(screen.getByText('Open')).toBeTruthy()
  })

  it('draws the relation graph when any decision is linked', () => {
    const { container } = render(<ShareDecisions projects={projects([
      { id: 'a', name: 'Append-only events', decision_status: 'accepted', required_by: [ref('b', 'Replay')] },
      { id: 'b', name: 'Replay', decision_status: 'proposed', requires: [ref('a', 'Append-only events')] },
      { id: 'c', name: 'Loose one', decision_status: 'proposed' },
    ])} />)
    expect(screen.getByText(/of 3 decisions are linked/)).toBeTruthy()
    // Both ends of the edge are on the canvas; the record with no relation is counted, not drawn.
    const nodes = [...container.querySelectorAll('button[title]')].map(b => b.getAttribute('title'))
    expect(nodes).toEqual(expect.arrayContaining(['Append-only events', 'Replay']))
    expect(nodes).not.toContain('Loose one')
  })

  it('says so when nothing is linked rather than drawing an empty canvas', () => {
    render(<ShareDecisions projects={projects([{ id: 'a', name: 'Alone', decision_status: 'accepted' }])} />)
    expect(screen.getByText(/None of these 1 decisions is linked yet/)).toBeTruthy()
  })

  it('lists the first few records and keeps the rest behind show all', () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ id: `d${i}`, name: `Record ${i}`, decision_status: 'accepted' }))
    const { container } = render(<ShareDecisions projects={projects(many)} />)
    expect(container.querySelectorAll('[id^="share-decision-"]').length).toBe(8)
    fireEvent.click(screen.getByText('SHOW ALL 12 DECISIONS'))
    expect(container.querySelectorAll('[id^="share-decision-"]').length).toBe(12)
  })
})
