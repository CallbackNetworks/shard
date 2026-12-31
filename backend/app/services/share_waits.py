"""What waits for what on a share page, work the link does not show included (ADR-0202).

A dependency can reach out of what is shared. The page dropped such a wait, so a task held
up by another project looked free to start, and a link to one project whose waits all lead
out said nothing waits at all. It is counted now and never named: no title, no project and
no id of the task out there, only a number that is the same wherever the same task is meant,
so that one task holding up two is counted once.
"""

from collections import defaultdict

from sqlalchemy.orm import Session

from app.services import graph


def _unfinished(db: Session, task_ids: set[str]) -> dict[str, str | None]:
    """The status of each of ``task_ids`` that is not done and not in an archived project."""
    alive = {}
    for task in graph.task_views_for_ids(db, list(task_ids)) if task_ids else []:
        if task.status == "done":
            continue
        project = graph.project_of_task(db, task.id)
        if project is None or (project.status or "active") == "active":
            alive[task.id] = task.status
    return alive


def fill(db: Session, projects: list[dict]) -> None:
    """Give every task and subtask of a share payload its ``blocked_by`` and ``blocking``
    (tasks the link shows, by id and title), and ``unshared`` where there are tasks it does not.

    ``unshared.waits_for`` are unfinished tasks this one needs first, a failed one included,
    because nothing it was for has happened. ``unshared.waited_by`` are open tasks that need
    this one. Whether this one is itself still waiting is the page's to say (``readWaits``).
    """
    rows = [row for p in projects for task in p["tasks"] for row in (task, *task["subtasks"])]
    titles = {row["id"]: row["title"] for row in rows}
    needs, needed_by = graph.dependency_maps(db, titles)
    outside = {far for ends in (needs, needed_by) for fars in ends.values() for far in fars} - titles.keys()
    alive = _unfinished(db, outside)
    numbers: dict[str, int] = defaultdict(lambda: len(numbers) + 1)

    def shown(ids: list[str]) -> list[dict]:
        return [{"id": i, "title": titles[i]} for i in ids if i in titles]

    for row in rows:
        before, after = needs.get(row["id"], []), needed_by.get(row["id"], [])
        row["blocked_by"], row["blocking"] = shown(before), shown(after)
        waits_for = [numbers[i] for i in before if i in alive]
        waited_by = [numbers[i] for i in after if i in alive and not graph.is_closed(alive[i])]
        if waits_for or waited_by:
            row["unshared"] = {"waits_for": waits_for, "waited_by": waited_by}
