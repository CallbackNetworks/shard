# ADR-0201: Activity goes back as far as the reader asks

## Status
Accepted

## Date
2026-12-30

## Context
Activity on a share page listed the newest 80 updates and ended with "Earlier changes are not
listed." Then a day in "Updates by day" began to lead to its rows in Activity (ADR-0199). The
strip covers a year, so most of its days led nowhere: on the test data 44 of the 115 days with
updates were in the list. A reader who pressed another one was told how far the list went.

Sending the whole history with the page was not an option. The page is read again every half
minute, and the share assistant is handed the same payload as text.

## Decision
The page still comes with the newest 80. What is before them is fetched when it is asked for.

- `GET /share/node/{token}/changes?back_to=2026-08-01&tz=…` returns the list from the newest
  update back through that day and 80 more, and ends where a day ends. One parameter serves
  both askers: a day in the strip names itself, and "Show earlier" names the last day it has.
- It is the whole list and not a piece of it, so it stands in for the page's own and there is
  nothing to join. While it is in use it is read again every half minute like the page.
- The gates are the page's own (`_open_link`, which guest notes now use too): the link exists,
  has not run out, and its PIN was given. Without the PIN it is a 403, and the page asks for
  the PIN again.
- `changes` says `split` when its last day is not all there. Before, the page took `cut` for
  that, and a list that ended exactly with a day lost the day.

Every day with updates in the strip therefore offers "See this day in Activity", and the words
about how far the list goes are gone.

A press that has to fetch first waits where it is. The button says "Loading…" after a third of
a second, and "Not loaded. Try again" when it failed (`hooks/useLoad.js`). The page goes to the
day once it is there; reading another day or closing the panel meanwhile calls it off.

"Show earlier" adds below what is on screen. News that came in since the list was opened is not
put above somebody going down it (`goOn`); it comes in once the keyboard has left the list, as
before.

A day the reader was brought to says "Back to Analytics" beside its date. It goes back to the
strip with that day still read, so that the next day is one press away, and it folds the list
again: a day in summer had opened everything after it, over 100 days on the test data. It is on
that day and on no other, and it goes when the list is folded.

## Consequences
- Nothing more is public than before. The page already carried every task on the link; what is
  added is on which day something happened to it.
- Going to a day a year ago lays out every day after it as well, so that the list has no hole.
- Each call reads the whole history of the tasks on the link, as the page does (ADR-0199). A
  visitor who went back costs two such reads every half minute.
- There is no limit on how far back a call may go. One day holds a task once, so a day is never
  longer than the list of tasks the page already sends.
- The share assistant still knows the newest 80.
- Replaces the end of the list in ADR-0198 and ADR-0199.
