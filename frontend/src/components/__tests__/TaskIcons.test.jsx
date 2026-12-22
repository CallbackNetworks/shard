import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { PriorityIcon, StatusIcon, LabelChip, TypeBadge } from '../TaskIcons'
import { STATUS_COLOR } from '../../constants/theme'

function withClient(ui, seed) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  if (seed) qc.setQueryData(['node-types'], seed)
  return render(<QueryClientProvider client={qc}>{ui}</QueryClientProvider>)
}

describe('PriorityIcon', () => {
  it('renders high priority triangle', () => {
    const { container } = render(<PriorityIcon priority="high" />)
    expect(container.textContent).toBe('▲')
  })

  it('renders medium priority square', () => {
    const { container } = render(<PriorityIcon priority="medium" />)
    expect(container.textContent).toBe('■')
  })

  it('renders low priority triangle', () => {
    const { container } = render(<PriorityIcon priority="low" />)
    expect(container.textContent).toBe('▼')
  })

  it('renders medium icon for unknown priority', () => {
    const { container } = render(<PriorityIcon priority="unknown" />)
    expect(container.textContent).toBe('■')
  })

  it('applies a color style for high priority', () => {
    const { container } = render(<PriorityIcon priority="high" />)
    const span = container.querySelector('span')
    expect(span.style.color).toBeTruthy()
  })
})

describe('StatusIcon', () => {
  // The state has to survive without colour, so the fill is what is asserted.
  const filled = (status) => {
    const { container } = render(<StatusIcon status={status} />)
    return container.querySelectorAll('rect')[1]
  }

  it('is empty while nothing has started', () => {
    expect(filled('todo')).toBeUndefined()
  })

  it('is half full in progress and full when done', () => {
    expect(filled('in_progress').getAttribute('height')).toBe('4.5')
    expect(filled('done').getAttribute('height')).toBe('9')
  })

  it('takes the failed colour, and nothing else does', () => {
    expect(filled('failed').getAttribute('fill')).toBe(STATUS_COLOR.failed)
    expect(filled('done').getAttribute('fill')).not.toBe(STATUS_COLOR.failed)
  })

  it('says its state in words', () => {
    const { container } = render(<StatusIcon status="failed" />)
    expect(container.querySelector('svg').getAttribute('aria-label')).toBeTruthy()
  })
})

describe('LabelChip', () => {
  it('renders label name', () => {
    render(<LabelChip label={{ name: 'Bug', color: '#ff0000', type: 'label' }} />)
    expect(screen.getByText('Bug')).toBeTruthy()
  })

  it('applies label color', () => {
    const { container } = render(<LabelChip label={{ name: 'Feature', color: '#00ff00', type: 'label' }} />)
    const span = container.querySelector('span')
    expect(span.style.color).toBeTruthy()
  })

  it('renders decision icon for decision labels', () => {
    const { container } = render(
      <LabelChip label={{ name: 'Use PostgreSQL', color: '#5e6ad2', type: 'decision', decision_status: 'accepted' }} />
    )
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()
  })

  it('does not render decision icon for regular labels', () => {
    const { container } = render(
      <LabelChip label={{ name: 'Bug', color: '#ff0000', type: 'label' }} />
    )
    const svg = container.querySelector('svg')
    expect(svg).toBeFalsy()
  })

  it('renders proposed decision with decision icon', () => {
    const { container } = render(
      <LabelChip label={{ name: 'Maybe', color: '#aaa', type: 'decision', decision_status: 'proposed' }} />
    )
    expect(container.querySelector('svg')).toBeTruthy()
    expect(screen.getByText('Maybe')).toBeTruthy()
  })
})

describe('TypeBadge', () => {
  it('renders nothing for a built-in task', () => {
    const { container } = withClient(<TypeBadge type="task" />)
    expect(container.textContent).toBe('')
  })

  it('renders nothing when type is missing', () => {
    const { container } = withClient(<TypeBadge type={undefined} />)
    expect(container.textContent).toBe('')
  })

  it('renders the registry label for a custom task-like type', () => {
    withClient(<TypeBadge type="ticket" />, [{ key: 'ticket', label: 'Ticket', color: '#abcdef' }])
    expect(screen.getByText('Ticket')).toBeTruthy()
  })

  it('falls back to the raw type key when not in the registry', () => {
    withClient(<TypeBadge type="ticket" />, [])
    expect(screen.getByText('ticket')).toBeTruthy()
  })
})
