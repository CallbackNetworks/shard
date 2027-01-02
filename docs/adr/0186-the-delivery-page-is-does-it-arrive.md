# ADR-0186: The webhook page is does it arrive, and what was sent

## Status
Accepted

## Date
2026-12-24

## Context
The Webhook Logs page was a table of delivery rows with two filters. A webhook that stops
arriving makes no sound (ADR-0085), and the table did not say so either: somebody had to
filter by "failed", read status codes and work out for themselves that one place had been
refusing everything since Tuesday.

A page's picture answers that page's question, or there is no picture (ADR-0176). The
question here is whether what Shard sends gets there, and if not: where, since when, why,
and what can be done.

Reading the code for it turned up four things the old page hid:

- Retries do not follow the schedule the docs gave (1, 5, 30, 120, 360 minutes). The
  scheduler looks once an hour, so a failed delivery is tried again about hourly, five
  attempts in all.
- A delivery whose process was restarted in the middle stays `pending` for good. Nothing
  retries it and nothing said so.
- A delivery sent again by hand and delivered kept its `next_retry_at`.
- "Retry all" sent every failed row at once, in no order, to a place that might still be down.

A prototype went through several rounds with three reviewers (somebody using it for real, an
art director, an interface designer). The owner approved it after asking for sharper lines,
about half the words, and formal wording.

## Decision
**Two angles** on the desk the Overview, Activity, Goals, Analytics and Hierarchy pages stand
on. `?view=log` is the list; `?at=` is the place picked out; `?only=` and `?to=` are the
list's filters.

- **Delivery status.** One line for each integration over the last two weeks. Its height is
  how much arrived, smoothed over about an hour and a half, flat where nothing was sent. The
  line is not drawn while a place is silent, and each notification that did not arrive is one
  rose mark under it (grey when the outcome is unknown). The words say which integration,
  since when and why, with what can be done.
- **Delivery log.** Every delivery of the last two weeks, newest first, by day. A row opens
  in place to the response and the request.

**How a place stands is read from its deliveries** (`utils/deliveryStanding.js`), the same
reading the lines are drawn from:

- The newest decides. Three misses in a row, or misses over more than half a day, with
  nothing arriving after them: the place cannot be reached.
- One kind of event refused while the rest arrive is said as that: the place refuses that
  event. The whole place going silent outweighs it.
- One or two newest misses are "retrying" or "latest not delivered", not an outage.
- Misses with arrivals after them are past failures.
- A delivery cut off by a restart is "unconfirmed". It never cuts a line and never makes a
  place silent on its own.
- Something older that was sent again and arrived after the newest miss means the place is
  back, with the rest still to send.

**The server says what each delivery came to** (`services/delivery_admin.py`): `state` is
`ok`, `again` (will be retried), `gave` (given up), `cut` (pending for more than two minutes)
or `sending`; `why` is one of `key`, `gone`, `body`, `busy`, `moved`, `down`, `slow`, `lost`,
`cut`, from the status code and the error. `GET /deliveries/summary` returns every
integration with its deliveries of the window in that form, without payloads or headers. It
is on both API doors and in MCP (`list_deliveries(summary=true)`).

**Sending again asks first, and stops at the first failure.** `retry-all` now takes the
window's failed, dead and cut deliveries oldest first, sends them one at a time and stops at
the first that fails, returning how many arrived, how many remain and why it stopped. A
single delivery that was cut can be sent again too; the page says it may arrive twice. A
delivery that arrives clears its `next_retry_at`.

**What was removed:** the table, the status filter with four states, the Refresh button (the
page refreshes itself) and the detail dialog.

## Consequences
- The page reads two weeks. Older deliveries are still in the API and can still be purged
  from the page.
- Email integrations write no delivery rows, so the page can only say that it does not know
  about them. (Superseded by ADR-0188: an email is logged as a delivery.)
- A delivery cut off by a restart waits for a person. (Superseded by ADR-0203: a webhook is sent
  again once by itself, and carries an id.)
- `retry-all` changes its result shape: `stopped`, `remaining` and `why` are new, and it no
  longer sends everything when the place is still down.
- The docs now say what the scheduler does: about once an hour, five attempts in all.
- Shard does not follow redirects, so a moved URL is a failure with its own reason.
