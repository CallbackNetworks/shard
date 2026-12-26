# ADR-0191: A batch is announced after it is saved

## Status
Accepted

## Date
2026-12-26

## Context
The calls that create many tasks at once (the Trello, Linear and GitHub imports, the JSON
import, `POST /api/v1/projects/{id}/tasks/bulk`, duplicating a cycle, the assistant's
`batch_create_tasks`) run the create pipeline per task with `commit=False` and commit once
at the end, so a batch is saved whole or not at all.

The notifier committed anyway. It commits a delivery row before each send, so a target
that takes its ten seconds never holds SQLite's write lock, and it commits each bell entry.
With an integration subscribed to `task.created`, the first task of a batch was therefore
committed while the second was being made. A batch that failed half way kept its first
half, and the integration had already been told about it.

## Decision
- `notifier.hold(db)` keeps what is fired on that session until the transaction it is in
  commits. Delivery rows and bell entries are flushed with the caller's work, so they land
  or vanish with it. The sends start after the commit, each from a session of its own; a
  rollback drops them. Holding ends with that transaction.
- The owner of the commit calls it: the seven batch callers above. The pipeline does not
  call it for every `commit=False`, because a rule's action also runs with `commit=False`
  inside requests that commit in other places, and a send held there could wait for a
  commit that never comes.
- A row written inside a savepoint that was rolled back (the rules engine runs each rule in
  one) is gone by the time the sends start, so each delivery is looked up before it is
  sent. The session hooks fire for savepoints as well; only the outermost transaction ends
  a hold.
- Held webhooks go out side by side as before. Held mails go one after another, from a
  background task, and the bell is told once for the batch.

## Consequences
- A batch that fails leaves no task, no delivery row, no bell entry and no request to any
  integration.
- For a batch, mails are no longer sent inside the request. The request returns sooner, and
  each mail's result is in the delivery log as before.
- An import still keeps the rows that worked when one row is refused (ADR-0092). That is
  its contract and is unchanged.
- A new caller that creates many tasks with `commit=False` has to call `notifier.hold`
  first. `tests/test_batch_is_one_transaction.py` asks every batch door that no commit
  saves part of a batch.
- No migration and no change to any response.
