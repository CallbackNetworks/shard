# ADR-0202: A share page counts the waits that lead out of it

## Status
Accepted

## Date
2026-12-31

## Context
A task can wait for one in another project. A link to a single project shows neither the other
project nor its tasks, and the page dropped every such wait. A task held up from outside looked
free to start, a task holding up two others elsewhere was said to hold up one, and where every
wait led out the page had no Structure section at all: on the test data that was one of the
three projects with waits.

Two more waits were lost on the way. A subtask's were not in the payload, so they were missing
on a link to one person as well. A task in another project of the same link came without its
title, so "Needed first" left out a task that the page itself lists.

The payload did carry the id of the task outside, with an empty title.

## Decision
The wait is counted and never named.

- `services/share_waits.py` runs once over the whole link. `blocked_by` and `blocking`, on
  subtasks too, hold the tasks the link shows, by id and title. What it does not show is in
  `unshared: {waits_for, waited_by}`, which a task has only when there is any.
- `unshared` holds numbers, made for the one answer. The same task outside is the same number
  everywhere in it, so one that holds up two tasks is counted once. No id, title or project
  of it is sent; the ids that were sent before are gone.
- Only what still matters is in it: nothing done and nothing in an archived project, as on the
  Hierarchy page. A failed task outside still holds up what needs it.
- `readWaits` counts them (`needs`, `needed`) and gives them no row of their own: a row is a task
  the visitor can read about. The row says "waits for 1 task not shared here", or "1 task not
  shared here waits for it". The sentence over the rows counts them with the rest and says how
  many of them are not shared.
- A task held up from outside is never said to be ready to start, nor offered as the one to
  start with, nor as one that finishing another sets free.
- Failed work is not said to be ready to start either, here or on the Hierarchy page. It is
  still named as where to begin, because that is where the chain is stuck.
- These sentences are longer, so every one of them is set out of sight in the same place, and the
  longest decides the room over the rows from the start (ADR-0195 let it grow with each press).
- "Needed first" and "Needed for" under an opened task end with the same count.

## Consequences
- A visitor learns that unshared work exists and how many tasks of it touch this one. That is a
  little more than the page said, and no more than the payload told before.
- The chain stops at the edge. When A waits for something outside that itself waits for B, the
  page says that A waits and that B is waited for, and not that one leads to the other.
- What else holds up the work outside is not known here, so nothing is said about when it is done.
- The share assistant is handed the payload (ADR-0098) and can now say that a task is held up
  by work that is not shared.
- A few small queries more for each read, one or two for each unfinished task outside.
- The owner's Hierarchy page draws every project, has no `unshared`, and is as it was.
