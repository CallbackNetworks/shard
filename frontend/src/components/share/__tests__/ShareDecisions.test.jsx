import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

import ShareDecisions from '../ShareDecisions'
import { ShareLangProvider } from '../shareLang'

const ref = (id, title) => ({ id, title })
const projects = (decisions, more = {}) => [{ id: 'p1', name: 'Shard', decisions, ...more }]

describe('ShareDecisions', () => {
  it('renders nothing when the share carries no decisions', () => {
    const { container } = render(<ShareDecisions projects={projects([])} />)
    expect(container.firstChild).toBeNull()
  })

  it('says what a replaced decision was replaced by', () => {
    render(<ShareDecisions projects={projects([
      { id: 'new', name: 'Use PostgreSQL', decision_status: 'accepted', supersedes: [ref('old', 'Use MySQL')] },
      { id: 'old', name: 'Use MySQL', decision_status: 'superseded', superseded_by: [ref('new', 'Use PostgreSQL')] },
    ])} />)
    // Its own row, and the way to it from the row that is struck through.
    expect(screen.getAllByRole('button', { name: 'Use PostgreSQL' })).toHaveLength(2)
  })

  it('opens a record in place: its words, and what it is tied to', () => {
    render(<ShareDecisions projects={projects([{
      id: 'd1', name: 'Use PostgreSQL', decision_status: 'accepted', description: '## Context\nLocks.\n\n- One reason',
      governs: [ref('t1', 'Migrate the schema')], requires: [ref('d2', 'Append-only events')], conflicts_with: [ref('d3', 'Stay on one file')],
    }])} />)
    expect(screen.queryByText('Locks.')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'Use PostgreSQL' }))
    expect(screen.getByText('Context')).toBeTruthy()
    expect(screen.getByText('Locks.')).toBeTruthy()
    expect(screen.getByText('Decides: Migrate the schema')).toBeTruthy()
    expect(screen.getByText('Rests on: Append-only events')).toBeTruthy()
    expect(screen.getByText('Conflicts with: Stay on one file')).toBeTruthy()
  })

  it('keeps what is still open apart from what is settled', () => {
    render(<ShareDecisions projects={projects([
      { id: 'd1', name: 'Held', decision_status: 'accepted' },
      { id: 'd2', name: 'Open', decision_status: 'proposed' },
    ])} />)
    expect(screen.queryByText('Open')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Waiting/ }))
    expect(screen.getByText('Open')).toBeTruthy()
    expect(screen.queryByText('Held')).toBeNull()
  })

  it('names the project only where there is more than one', () => {
    const { rerender } = render(<ShareDecisions projects={projects([{ id: 'd1', name: 'A', decision_status: 'accepted' }])} />)
    expect(screen.queryByText('Shard')).toBeNull()
    expect(screen.queryByText('Not filed under anything')).toBeNull()
    rerender(<ShareDecisions projects={[
      ...projects([{ id: 'd1', name: 'A', decision_status: 'accepted' }]),
      { id: 'p2', name: 'Relay', decisions: [{ id: 'd2', name: 'B', decision_status: 'accepted' }] },
    ]} />)
    expect(screen.getByText('Shard')).toBeTruthy()
    expect(screen.getByText('Relay')).toBeTruthy()
  })

  it('draws the first of a long list and keeps the rest behind show all', () => {
    const many = Array.from({ length: 50 }, (_, i) => ({ id: `d${i}`, name: `Record ${i}`, decision_status: 'accepted' }))
    const { container } = render(<ShareDecisions projects={projects(many)} />)
    expect(container.querySelectorAll('article')).toHaveLength(40)
    fireEvent.click(screen.getByRole('button', { name: 'Show all 50' }))
    expect(container.querySelectorAll('article')).toHaveLength(50)
  })

  it('reads in the visitor\'s language, borrowed log included', () => {
    localStorage.setItem('share.lang', 'zh-TW')
    localStorage.setItem('lang', 'en')
    render(<ShareLangProvider><ShareDecisions projects={projects([{ id: 'd1', name: 'A', decision_status: 'deprecated' }])} /></ShareLangProvider>)
    expect(screen.queryByText(/dropped/i)).toBeNull()
    expect(screen.getByRole('button', { name: /^歷史/ })).toBeTruthy()
    localStorage.clear()
  })
})
