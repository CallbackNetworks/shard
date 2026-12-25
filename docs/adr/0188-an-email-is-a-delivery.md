# ADR-0188: An email is a delivery

## Status
Accepted

## Date
2026-12-25

## Context
The delivery page (ADR-0186) answers "does it arrive" from the rows in `webhook_deliveries`.
An email integration wrote none: `fire_notifications` sent the mail and threw the result
away. So the page could only say "not logged" for it, a failed mail was never tried again,
and an integration with no mail server behind it was silent for good with nothing on any
screen saying so.

## Decision
- An email notification writes a delivery row like a webhook does. `request_url` is
  `mailto:` and the recipients, there are no headers, and the payload is the same one a
  webhook would have carried.
- "Arrived" means the mail server took it. Whether it reached an inbox is known to the mail
  server alone; the page does not claim more than that.
- A mail the server did not take is `failed` and is tried again on the same schedule as a
  webhook, five attempts in all. Sending one again by hand, and sending a place's misses
  again, go by mail too.
- With no recipients, or no mail server set up, trying again changes nothing: the row is
  given up at once.
- Three reasons join the fixed set: `mail` (the server did not accept it), `nomail` (no mail
  server is set up) and `nobody` (no recipients). They are read off the row's `error`, which
  for an email is one of three fixed strings in `notifier`.
- In the summary, `kind` is `off` for any disabled integration, email included. `mail` is
  kept for an active email integration, but the page reads it like any other place: a line,
  breaks where nothing got through, the reason and what can be done.
- A test mail that is actually sent is logged too, so the test shows on the page. With no
  recipients or no mail server the test answers with that error and logs nothing.

## Consequences
- The "not logged" tag, sentence and board are gone from the page and its strings.
- The delivery log now holds recipient addresses, as it holds webhook URLs, until the log
  is cleared. They are the integration's own `email_to`. `GET /api/v1/deliveries` with no
  integration named used to hand a container-scoped key every row; it now returns only the
  rows of integrations that key may read, as the summary already did.
- The row is committed before the mail server is asked, as the webhook path does, so a slow
  server does not hold SQLite's write lock. A caller that creates many tasks in one
  transaction is therefore committed part-way when an integration listens, which was
  already so for webhooks.
- Mails sent before this change have no rows; an email place starts as "nothing sent yet".
- No migration: the table and its columns are unchanged.
