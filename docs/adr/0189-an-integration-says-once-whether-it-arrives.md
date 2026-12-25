# ADR-0189: An integration says once whether it arrives

## Status
Accepted

## Date
2026-12-25

## Context
Each card on the integrations page carried two things about delivery: a line of numbers
(success rate, average latency, last success, "N dead") and a folding table of the newest
rows with its own filters and retry buttons. Both came from before the delivery page
(ADR-0186) and read the rows a second way. The numbers did not answer the question a person
has on this page, "is this one getting through", and could contradict the delivery page: a
place that failed once last week and has delivered since read as "90.9% success, 1 dead".
The table was a smaller copy of the delivery log.

## Decision
- A card says it in one line, `components/integrations/Arrives.jsx`: how the place stands,
  why, and a link to its rows on the delivery page (`/webhook-logs?view=log&to=<id>`, with
  `only=missed` when something was not delivered).
- The line is the delivery page's own reading: the same summary (`GET /deliveries/summary`),
  the same `readPlace`, the same reason words. `standingOf` in
  `components/deliveries/words.js` words it without the name, which the card already shows.
- Rose marks only a place that is failing now (`broken`, `part`, `last1`). There the link is
  the count of what was lost, unless that is one and the line has already said so. A failure that is over says so in the standing itself.
- A place switched off says nothing; if it has rows, the link to them stays.
- While the summary is on its way an active card holds the row, so it does not grow. With
  no answer the card says so and keeps the plain link.
- Creating, editing, deleting and testing an integration refresh the summary; a test adds
  a row to the log (ADR-0190).
- `HealthStats`, `DeliveryLog` and `DeliveryDetailModal` are removed with their strings and
  their two client calls.

## Consequences
- Retry, retry-all, the filters and a row's response body are on the delivery page only,
  one click from the card.
- Success rate and average latency are no longer shown anywhere in the app.
  `GET /integrations/{id}/health` and `GET /integrations/{id}/deliveries` stay in both APIs
  and in MCP for scripts and agents; the web app no longer calls them.
- The reading needs the two-week summary, so the line knows nothing older than that. A
  place whose last row is older reads as "no matching events in the last two weeks".
