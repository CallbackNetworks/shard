# Structure: where work lives

This chapter explains the one idea that makes the rest of the app make sense. It is
short, and worth reading properly.

## Two different lines

Things are connected in two ways, and keeping them apart is the whole trick.

**`contains` — where something lives.**
An organization contains an identity, which contains a project, which contains
tasks. This is the nesting that progress bars and counts roll up through. If you
move a project into a different identity, that is a change to `contains`.

**`owns` — whose something is.**
An identity owns a project. That is a statement about responsibility, and it says
nothing about where the work sits.

They are kept as separate lines because folding them together would make "this is
mine" read as one more level of nesting. A project can live in one place and belong
to someone who is somewhere else.

## The Hierarchy page

![Where the work is](/guide/09-structure-map.png)

The Hierarchy page answers two questions. The first is **where the work is**. Every
unfinished task is one line, from the organization, through the persona, to the project it
is in. Where the lines are thick is where the work is, and the sentence says it in words.

- An **orange** end is a late task. A **rose** one has something failed in it.
- A **dashed** line is a project that belongs to somebody but is not filed under them: there
  is an `owns` line and no `contains`. Press it and *File it there* puts it in its place. You
  can undo that.
- Work that nobody has stands at the bottom, under *With no owner*.
- A project under two people is one row with lines from both. Its tasks count once.

Press any name to follow its lines and read about that one alone. Press it again, press
Escape or go back, and it is about everything again.

![What waits for what](/guide/29-what-waits.png)

The second is **what waits for what**. A line runs from the task that comes first to the
task that waits for it. The sentence names the one holding up the most that nothing is
holding up in turn, which makes it the one to start on. You make these on a task, under its
dependencies.

On a phone both are lists, in the same order, with the lines down the side.

## How big is a project?

There is one answer, and every screen uses it: **the top-level tasks anywhere in its
`contains` nesting.**

That single sentence is applied by the project page, search, the public share page,
the API, the summary emails and the assistant. If two screens ever disagree about
the size of a project, that is a bug rather than two reasonable readings.

Two consequences worth knowing:

- **Sub-projects count.** A project holding three sub-projects reports all of their
  tasks. Otherwise, inserting a level would make work vanish from the level above.
- **Subtasks do not double-count.** Breaking a task into five steps does not turn one
  task into six. Task *listings* still show them — they are real work — but the
  *size* number counts top-level tasks.
