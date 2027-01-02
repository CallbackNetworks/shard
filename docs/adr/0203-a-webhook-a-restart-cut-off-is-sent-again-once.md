# ADR-0203: A webhook a restart cut off is sent again once

## Status
Accepted

## Date
2027-01-02

## Context
A notification whose process stops while it is being sent stays `pending`. ADR-0186 named that
state `cut`, showed it as unconfirmed and left it to a person, because sending it again may
deliver it twice. Every deploy restarts the process, so this is not rare, and a webhook nobody
sent again is one that silently did not arrive.

Nothing in the request let a receiver tell a repeat from a second event, which was the whole
case against sending it again. The same was already true of an ordinary retry: a target that
took the message and answered too late was sent it again with no sign of it.

The owner decided: send it again once, and give every notification an id.

## Decision
**Every webhook carries `X-Shard-Delivery`**, the id of its row in the delivery log. It is the
same on every attempt: the hourly retry, sending again by hand, and this. The body does not
change either, so neither does its signature. Shard's own value wins over a custom header of
that name.

**As it starts, Shard sends again what the last process was cut off from**
(`notifier.resend_cut`, called once by the scheduler loop before its first hour). That is a
webhook still `pending` from before this process started, at most a day old, to an integration
that is switched on. It counts as an attempt, and one that fails is retried about hourly like
any other.

**Once.** The row is marked (`error`) and committed before the send. A process killed in the
middle of it leaves a row that has had its turn, so a server that keeps crashing does not keep
sending. Claiming the row in one `UPDATE` also keeps two processes from both sending it.

**Left to a person, as before:** one cut off twice, one older than a day, a test, a place that
is switched off, and an email. A mail reader has no header to look at; a second copy is simply
a second mail.

## Consequences
- A receiver may get a notification twice. One that must not act twice keeps the ids it has
  seen.
- The page still says "unconfirmed" for what is left. Its words and its button did not change.
- It relies on one process per database (ADR-0101). With two, one starting would take what the
  other is still sending for cut off, and send it a second time under the same id.
- The first start with this in it also sends what earlier restarts cut off in the last day, and
  nothing older.
