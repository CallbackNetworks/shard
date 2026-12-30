// What a share page says changed lately (ADR-0198): the server says what a day made of which
// task (`backend/app/services/share_changes.py`), once a day each; this lays the days out.
import { readerDay } from './readerDay'

/** What came of the work first, then what began, then what was said about it. */
export const KINDS = ['done', 'failed', 'in_progress', 'todo', 'created', 'commented']

/**
 * `{ events, cut, split }` as `[{ day, part, groups: [{ kind, items }] }]`, the newest day first.
 * `day` is the reader's, as the server wrote it down: the counts go by the same days. A list that was cut short may
 * end in the middle of a day (`split`), which is left out where the days after it make a
 * screen of news. Where they do not it stays and is `part`, so that nothing counts what was
 * not sent.
 */
export function changeDays(changes) {
  const days = new Map()
  for (const e of changes?.events || []) {
    const day = readerDay(e.day)
    days.set(day, [...(days.get(day) || []), e])
  }
  const all = [...days].sort(([a], [b]) => b - a).map(([day, told], i) => {
    const groups = KINDS.map(kind => ({ kind, items: told.filter(e => e.kind === kind) })).filter(g => g.items.length)
    return { day, part: !!changes.split && i === days.size - 1, groups }
  })
  if (changes?.split && all.slice(0, -1).reduce((sum, d) => sum + rowsOf(d), 0) >= SCREEN) all.pop()
  return all
}

/** `told`, gone on with what came before it from `got`, a list that goes further back. What is
 * on screen stays as it was: news that came in since is not put above somebody going down. */
export function goOn(told, got) {
  const last = told.events.at(-1).day
  return { ...got, events: [...told.events.filter(e => e.day > last), ...got.events.filter(e => e.day <= last)] }
}

/** At most this many of one kind in a day before the rest are a number. */
export const EACH = 5
/** One more is shown rather than counted: "1 more" takes the room it would have saved. */
export const cutTo = (items, most = EACH) => (items.length > most + 1 ? items.slice(0, most) : items)

/** About as many tasks as a screen holds. */
const SCREEN = 10
const rowsOf = day => day.groups.reduce((sum, g) => sum + cutTo(g.items).length, 0)

/** How many days, none of them split, make so many screens of news. */
export function daysFor(days, screens) {
  let n = 0
  for (let i = 0; i < screens; i++) {
    for (let seen = 0; n < days.length && seen < SCREEN; n++) seen += rowsOf(days[n])
  }
  return n
}

/** Every task a link carries, by id: `{ task, parent }`. A subtask is sent under the task it is
 * part of, with its name and its status and no more. */
export function tasksOnLink(projects) {
  const found = new Map()
  for (const { tasks } of projects) {
    for (const task of tasks || []) {
      found.set(task.id, { task, parent: null })
      for (const sub of task.subtasks || []) found.set(sub.id, { task: sub, parent: task })
    }
  }
  return found
}
