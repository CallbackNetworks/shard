# ADR-0190: A test is not a notification

## Status
Accepted

## Date
2026-12-25

## Context
Pressing Test on an integration sends one request and logs it as a delivery with the event
`test` (for email since ADR-0188). The delivery page and the line on the integration's card
(ADR-0189) read how a place stands from those rows, so a test that failed counted as a
notification that did not arrive: a place that had delivered everything read "latest
notification not delivered" after one failed test, its count of misses went up by one, the
scheduler tried the test again for hours, and "send the misses again" sent it too. A test
asks whether the place can be reached right now. Nothing was lost when it says no.

## Decision
- A test stays in the log, so what the target answered can be looked up, and counts for
  nothing else. The event name is `delivery_admin.TEST_EVENT`.
- `GET /deliveries/summary` leaves tests out of `sent` and gives their number in the window
  as `tests`. So no reading made from the summary (the page, the card, an agent) sees one.
- A test that fails is given up at once (`dead`, no `next_retry_at`). The scheduler also
  skips a `test` row left `failed` from before this rule.
- A `test` row left `failed` from before this rule reads as given up (`state: "gave"`), not
  as waiting for a retry that will not come.
- `retry-all` leaves tests alone. One test can still be sent again by hand from its row; the
  answer is shown on the row and does not change how the page reads the place.
- The name is reserved: a rule may not `fire_event` an event called `test` (422), and one
  saved earlier is not offered as an event to subscribe to. Otherwise a rule's real
  notifications would count for nothing.
- `GET /integrations/{id}/health` does not count tests.
- On the delivery page the whole log shows tests and its title counts them (`sent` plus
  `tests`), so the title is still the number of rows. The "not delivered" and "retry
  pending" slices leave them out, so a link that says "5 not delivered" opens five rows.

## Consequences
- After a failed test the card and the page say what they said before it. The answer to
  the test is on the card, under the buttons, with the status code and the reason.
- A place that has only ever been tested reads "no matching events in the last two weeks"
  and keeps a link to the log.
- When tests are all that was sent anywhere, the delivery page still says nothing was
  sent, and adds a link to the log that holds them.
- `GET /deliveries?status=failed` still returns test rows; a caller tells them by
  `event: "test"`.
- No migration. Test rows already stored as `failed` are never retried and stay as they
  are until the log is cleared.
