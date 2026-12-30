import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { readerDay } from '../../../utils/readerDay'
import List from '../ShareChanges'

// The page keeps which rows are open.
function ShareChanges({ open = [], ...props }) {
  const [opened, setOpened] = useState(() => new Set(open))
  return <List {...props} opened={opened} setOpened={setOpened} />
}

// The reader's own day, as the server writes it down.
const on = n => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - n); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
const event = (ago, kind, title, project_id = 'p1') => ({ day: on(ago), kind, id: `${ago}-${title}`, title, project_id })
const many = (ago, n, kind = 'created') => Array.from({ length: n }, (_, i) => event(ago, kind, `Task ${ago}-${i}`))
const one = [{ id: 'p1', name: 'Relay' }], two = [...one, { id: 'p2', name: 'Beacon' }]
const show = (events, { cut = false, projects = one } = {}) => render(<ShareChanges changes={{ events, cut, split: cut }} projects={projects} />)

describe('ShareChanges', () => {
  it('says what became of which task, by day', () => {
    const { container } = show([event(0, 'done', 'Ship it'), event(1, 'failed', 'Load test')])
    expect([...container.querySelectorAll('section')].map(s => s.textContent)).toEqual(['TodayDoneShip it', 'YesterdayFailedLoad test'])
  })

  it('names the project only where there are several', () => {
    const { unmount } = show([event(0, 'done', 'Ship it', 'p2')])
    expect(screen.queryByText('Beacon')).toBeNull()
    unmount()
    show([event(0, 'done', 'Ship it', 'p2')], { projects: two })
    expect(screen.getByText('Beacon')).toBeTruthy()
  })

  it('folds a long list into a number, and opens it', () => {
    show(many(0, 9))
    expect(screen.getAllByRole('listitem')).toHaveLength(5)
    fireEvent.click(screen.getByRole('button', { name: '4 more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(9)
  })

  it('goes to a day that was asked for, with later days under it, and is not kept there', () => {
    const changes = { events: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].flatMap(d => many(d, 4)), cut: false }
    function Page() {
      const [aim, setAim] = useState({ day: readerDay(on(5)), going: 'auto' })
      return <ShareChanges changes={changes} projects={one} aim={aim} setAim={setAim} onBack={went} />
    }
    const went = vi.fn()
    const { container } = render(<Page />)
    const days = () => [...container.querySelectorAll('section')]
    const at = () => days().findIndex(s => s.hasAttribute('data-came'))
    expect(at()).toBe(4)
    expect(document.activeElement).toBe(days()[4].querySelector('h3'))
    expect(days()).toHaveLength(10)
    // The way back is on that day and on no other.
    fireEvent.click(within(days()[4]).getByRole('button', { name: 'Back to Analytics' }))
    expect(went).toHaveBeenCalledWith(readerDay(on(5)))
    expect(screen.getAllByRole('button', { name: 'Back to Analytics' })).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(days()).toHaveLength(12)
    expect(screen.getByRole('button', { name: 'Show less' }).getAttribute('aria-expanded')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(days()).toHaveLength(3)
    expect(at()).toBe(-1)
    expect(screen.queryByRole('button', { name: 'Back to Analytics' })).toBeNull()
  })

  it('gives no number where not everything was sent', () => {
    show(many(0, 80), { cut: true })
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }))
    expect(screen.getAllByRole('listitem')).toHaveLength(80)
  })

  it('opens earlier days a screen at a time and puts the reader at the first of them', () => {
    show([1, 2, 3, 4, 5, 6, 7, 8].flatMap(d => many(d, 4)))
    const days = () => screen.getAllByRole('heading', { level: 3 })
    expect(days()).toHaveLength(3)
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(days()).toHaveLength(6)
    expect(document.activeElement).toBe(days()[3])
    fireEvent.click(screen.getByRole('button', { name: 'Show earlier' }))
    expect(days()).toHaveLength(8)
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }))
    expect(days()).toHaveLength(3)
  })

  describe('at the end of a list that was cut', () => {
    const near = [1, 2, 3].flatMap(d => many(d, 4)), far = [4, 5, 6, 7].flatMap(d => many(d, 4))
    const days = () => screen.getAllByRole('heading', { level: 3 })
    const more = () => screen.getByRole('button', { name: 'Show earlier' })
    const brings = (told, got) => {
      const onEarlier = vi.fn(got)
      // The page has the longer list from then on too.
      function Page() {
        const [changes, setChanges] = useState({ events: told, cut: true, split: false })
        const ask = async day => { const longer = await onEarlier(day); setChanges(longer); return longer }
        return <ShareChanges changes={changes} projects={one} onEarlier={ask} />
      }
      render(<Page />)
      return onEarlier
    }

    it('fetches what came before and puts the reader at the first day of it', async () => {
      const onEarlier = brings(near, async () => ({ events: [event(0, 'done', 'Since then'), ...near, ...far], cut: false, split: false }))
      expect(days()).toHaveLength(3)
      await act(async () => fireEvent.click(more()))
      expect(onEarlier).toHaveBeenCalledWith(on(3))
      expect(days()).toHaveLength(6)
      expect(document.activeElement).toBe(days()[3])
      // What came in since is not put above somebody going down.
      expect(screen.queryByText('Since then')).toBeNull()
      fireEvent.click(more())
      expect(days()).toHaveLength(7)
      expect(onEarlier).toHaveBeenCalledTimes(1)
      expect(screen.getByRole('button', { name: 'Show less' })).toBeTruthy()
    })

    it('leaves the keyboard where the reader took it meanwhile', async () => {
      let come
      brings(near, () => new Promise(yes => { come = yes }))
      const elsewhere = document.body.appendChild(document.createElement('input'))
      fireEvent.click(more())
      elsewhere.focus()
      await act(async () => come({ events: [...near, ...far], cut: false, split: false }))
      expect(days()).toHaveLength(6)
      expect(document.activeElement).toBe(elsewhere)
      elsewhere.remove()
    })

    it('stays with the last day where the rest of it was all there was', async () => {
      render(<ShareChanges changes={{ events: many(0, 8), cut: true, split: true }} projects={one} onEarlier={async () => ({ events: many(0, 12), cut: false, split: false })} />)
      expect(screen.getByRole('button', { name: 'Show more' })).toBeTruthy()
      await act(async () => fireEvent.click(more()))
      expect(screen.getByRole('button', { name: '7 more' })).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Show earlier' })).toBeNull()
      expect(document.activeElement).toBe(days()[0])
    })

    it('says that it waits, asks once, and offers to try again', async () => {
      vi.useFakeTimers()
      let fail
      const onEarlier = brings(near, () => new Promise((_, no) => { fail = no }))
      fireEvent.click(more())
      fireEvent.click(more())
      expect(onEarlier).toHaveBeenCalledTimes(1)
      await act(async () => vi.advanceTimersByTime(400))
      expect(screen.getByRole('button', { name: 'Loading…' })).toBeTruthy()
      await act(async () => fail(new Error('offline')))
      vi.useRealTimers()
      expect(screen.getByRole('status').textContent).toBe('Not loaded. Try again')
      expect(days()).toHaveLength(3)
      fireEvent.click(screen.getByRole('button', { name: 'Not loaded. Try again' }))
      expect(onEarlier).toHaveBeenCalledTimes(2)
    })
  })
})

describe('the date of a day', () => {
  it('carries its year only where the day and month could be another\'s', () => {
    show([event(20, 'done', 'Lately'), event(400, 'done', 'Long ago')])
    const [near, far] = screen.getAllByRole('heading', { level: 3 }).map(h => h.textContent)
    expect(near).not.toMatch(/\d{4}/)
    expect(far).toMatch(/\d{4}/)
  })
})

describe('a row and its task', () => {
  const late = new Date(Date.now() - 3 * 86400000).toISOString()
  const tasks = [
    { id: '0-Ship it', title: 'Ship it', status: 'done', description: 'Why it matters', subtasks: [{ id: '0-Pack', title: 'Pack', status: 'todo' }] },
    { id: '0-Plain', title: 'Plain', status: 'done', due_date: late },
    { id: '1-Back again', title: 'Back again', status: 'in_progress', due_date: late },
  ]
  const events = [event(0, 'done', 'Ship it'), event(0, 'done', 'Plain'), event(0, 'done', 'Pack'), event(1, 'done', 'Back again')]
  const open = (props = {}, news = events) => render(<ShareChanges changes={{ events: news, cut: false }} projects={[{ ...one[0], tasks }]} token="t" {...props} />)
  const press = name => fireEvent.click(screen.getByRole('button', { name }))

  it('opens in place to what the link says about the task', () => {
    open()
    expect(screen.queryByText('Why it matters')).toBeNull()
    press('Ship it')
    expect(screen.getByRole('button', { name: 'Ship it' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByText('Why it matters')).toBeTruthy()
    expect(screen.queryByText(/Now/)).toBeNull()
    press('Ship it')
    expect(screen.queryByText('Why it matters')).toBeNull()
  })

  it('says how the task stands now where that is something else, and that it is late', () => {
    const { container } = open()
    press('Back again')
    expect(container.textContent).toContain('Now: In progress, 3 days late')
  })

  it('names the task a subtask is part of', () => {
    const { container } = open()
    press('Pack')
    expect(container.textContent).toContain('Now: To doPart of: Ship it')
  })

  it('leaves a row alone that has nothing more to say, or only how it stands now', () => {
    open({}, [event(0, 'done', 'Plain'), event(0, 'created', 'Plain')])
    expect(screen.queryByRole('button', { name: 'Plain' })).toBeNull()
  })

  it('takes a note on every task where the link takes notes, and none on a subtask', () => {
    open({ guestNotesEnabled: true })
    press('Pack')
    expect(screen.queryByRole('textbox')).toBeNull()
    press('Plain')
    expect(screen.getAllByRole('textbox').length).toBeGreaterThan(0)
  })

  it('shows the day of an open row wherever the list is laid out anew', () => {
    const news = [...many(0, 5), ...many(1, 5), ...many(2, 4), event(3, 'done', 'Back again')]
    const at = [{ ...one[0], tasks: [{ ...tasks[2], id: '3-Back again' }] }]
    render(<ShareChanges open={[`${readerDay(on(3))}/3-Back again`]} changes={{ events: news, cut: false }} projects={at} token="t" />)
    expect(screen.getByRole('button', { name: 'Back again' }).getAttribute('aria-expanded')).toBe('true')
  })

  describe('while the page reads its data again', () => {
    const list = (news, more) => <ShareChanges {...more} changes={{ events: news, cut: false }} projects={[{ ...one[0], tasks }]} token="t" guestNotesEnabled />
    const note = () => screen.getByRole('textbox', { name: 'Note' })
    const started = [event(0, 'in_progress', 'Ship it')]

    it('stands still while a row is open or the keyboard is in it, and then takes the news', () => {
      const { container, rerender } = render(list([event(0, 'done', 'Ship it')]))
      press('Ship it')
      note().focus()
      fireEvent.change(note(), { target: { value: 'Half a' } })
      const writing = note()
      rerender(list(started))
      expect(note()).toBe(writing)
      expect(document.activeElement).toBe(writing)
      expect(container.querySelector('dt').textContent).toBe('Done')
      fireEvent.submit(writing.closest('form'))
      writing.blur()
      rerender(list(started))
      expect(note()).toBe(writing)
      const row = screen.getByRole('button', { name: 'Ship it' })
      row.focus()
      fireEvent.click(row)
      rerender(list(started))
      expect(document.activeElement).toBe(row)
      expect(container.querySelector('dt').textContent).toBe('Done')
      row.blur()
      rerender(list(started))
      expect(container.querySelector('dt').textContent).toBe('Started')
      press('Ship it')
      expect(note().value).toBe('Half a')
    })

    it('does not put an open row behind the number, and closes it with the rest', () => {
      const four = Array.from({ length: 4 }, (_, i) => event(0, 'done', `Older ${i}`))
      // Laid out anew, as after a resize, with the row still open.
      const open = [`${readerDay(on(0))}/0-Plain`]
      render(list([event(0, 'done', 'New 1'), event(0, 'done', 'New 2'), event(0, 'done', 'New 3'), ...four, event(0, 'done', 'Plain'), event(0, 'done', 'Last')], { open }))
      expect(screen.getByRole('button', { name: 'Plain' }).getAttribute('aria-expanded')).toBe('true')
      press('1 more')
      press('Show less')
      expect(screen.queryByRole('button', { name: 'Plain' })).toBeNull()
      expect(screen.getByRole('button', { name: '4 more' })).toBeTruthy()
    })
  })
})
