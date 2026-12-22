# Decisions

A decision record answers "why is this the way it is?" — the question a task list
has no place for, and the one somebody asks six months later when everyone who was
in the room has forgotten.

![The decisions room](/guide/10-decisions.png)

## One question at a time

The top of the page asks you **one** thing: a decision that is still open, why it came
up, and what is proposed. *Accept* it, *Turn* it *down*, or say *Later* to see the next.
*Read it all* opens the whole record. Turning something down does not delete it — a
decision that was considered and refused is still something that was decided.

## Writing one

Click *New decision*. Write what you chose and what you considered. It starts as
proposed, and moves through these states:

| State | Means |
|---|---|
| **Proposed** | Still deciding. Waiting on you. |
| **Accepted** | This is how it is. |
| **Deprecated** | Still true on paper, do not build on it. |
| **Superseded** | Replaced by another decision, which is named. |

A decision lives inside a project, the same way a task does. It appears on the
project's public share page, so somebody reading about your work sees not just what
you did but why.

## The history

Below is every decision that has been settled, newest first, with a line down the side.

- The **grey line** is what holds today. A dot on it is a decision in force.
- A **coloured line** is a replacement: it leaves the newer decision and runs down to
  the one it replaced, whose name is crossed out.
- A **hollow grey dot** is a decision that was dropped with nothing in its place.

Rest the pointer on any row and its whole chain lights up. The names under a row —
"Replaced …", "Now …" — are links to the other end.

Click a decision's name to read it in place. Everything you can do to it is there too.

*Replaced* sets each chain apart so you can read how one idea changed. *Waiting* lists
everything you have not answered yet. You can narrow all of them to one project, or
search; a search always keeps a chain whole.

## Connecting decisions to each other

This is what makes a set of records useful rather than a folder of notes. An open
decision offers four kinds of link, two as words and two behind its `⋯` menu:

**Supersedes** — this decision replaces that one. Recording it also marks the far
end as superseded, because the link and the state change are one act, and doing them
separately leaves you one failed click away from a dead end that claims to be live.

**Requires** — this only holds while that one does. Reading it backwards answers
"what falls over if we reopen this premise?", which is the question you actually
have when reconsidering something.

**Governs** — this decision decides that work. The direction is deliberate: a task
is not *labelled with* a decision; a decision *decides* the task. You can add this
link from either end — from the decision, or from the "governed by" strip on the
task or project itself.

**Conflicts with** — these two contradict each other. It is symmetric: write it from
either end and it is the same link, and both records report it.

A conflict is a question, not a verdict. Resolve it by superseding one side. There
is deliberately no "resolve" button, because deleting one side of a contradiction
destroys the evidence that it existed.

## The graph view

![The decision graph](/guide/22-decisions-graph.png)

Switch to *Relations* and the same records are drawn as a picture.

The layout is not a floating physics simulation — position means something. Column
zero is the foundations, following an arrow rightwards follows a premise to its
conclusion, and work a decision governs sits below it.

Click a node and everything it does not touch dims, and its full record
appears below. So noticing a missing link and adding it happens on one screen.

Records connected to nothing are excluded from the graph and **counted** — the page
says "99 with no relations — show" rather than quietly dropping them.

The kinds of line are told apart by their dash pattern and a small glyph rather than
by colour, because this page spends its colour on state. A conflict is drawn with no
arrowhead, because the claim points both ways.
