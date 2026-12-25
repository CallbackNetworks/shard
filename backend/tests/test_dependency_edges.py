"""Task dependencies are mirrored as depends_on edges (ADR-0032, phase 2 dual-write)."""

from app.models import Edge
from app.services import graph
from tests.factories import make_task


def _task(client, pid, title):
    return client.post("/api/nodes", json={"type": "task", "container_id": pid, "title": title}).json()["id"]


def test_dependency_creates_and_removes_edge(client, db, sample_project):
    pid = sample_project.id
    a = _task(client, pid, "A")
    b = _task(client, pid, "B")

    # A depends on B (A blocked by B)
    resp = client.post(f"/api/projects/{pid}/tasks/{a}/dependencies/{b}")
    assert resp.status_code == 201
    prereqs = graph.neighbors(db, a, graph.REL_DEPENDS_ON, direction="out")
    assert [n.id for n in prereqs] == [b]

    resp = client.delete(f"/api/projects/{pid}/tasks/{a}/dependencies/{b}")
    assert resp.status_code == 204
    assert graph.neighbors(db, a, graph.REL_DEPENDS_ON, direction="out") == []


def test_a_ring_of_tasks_waiting_on_each_other_is_refused(client, db, sample_project):
    pid = sample_project.id
    a, b, c = (_task(client, pid, t) for t in "ABC")
    assert client.post(f"/api/projects/{pid}/tasks/{a}/dependencies/{b}").status_code == 201
    assert client.post(f"/api/projects/{pid}/tasks/{b}/dependencies/{c}").status_code == 201

    # Directly back, and around through B.
    assert client.post(f"/api/projects/{pid}/tasks/{b}/dependencies/{a}").status_code == 400
    resp = client.post(f"/api/projects/{pid}/tasks/{c}/dependencies/{a}")
    assert resp.status_code == 400
    assert graph.prerequisite_ids(db, c) == []

    # The generic edge door is the same relation, so it refuses too.
    resp = client.post(f"/api/nodes/{c}/edges", json={"target_id": a, "rel_type": "depends_on"})
    assert resp.status_code == 400


def test_writing_the_same_dependency_twice_is_still_idempotent(client, db, sample_project):
    pid = sample_project.id
    a, b = _task(client, pid, "A"), _task(client, pid, "B")
    for _ in range(2):
        assert client.post(f"/api/projects/{pid}/tasks/{a}/dependencies/{b}").status_code == 201
    assert graph.prerequisite_ids(db, a) == [b]


def test_an_edge_inside_a_ring_stored_earlier_can_still_be_written_again(client, db, sample_project):
    pid = sample_project.id
    a, b = _task(client, pid, "A"), _task(client, pid, "B")
    assert client.post(f"/api/projects/{pid}/tasks/{a}/dependencies/{b}").status_code == 201
    db.add(Edge(source_id=b, target_id=a, rel_type=graph.REL_DEPENDS_ON))  # a ring from before the guard
    db.commit()

    assert client.post(f"/api/projects/{pid}/tasks/{a}/dependencies/{b}").status_code == 201
    assert graph.add_edge(db, b, a, graph.REL_DEPENDS_ON) is not None


def test_waits_on_follows_the_chain_and_stops_on_a_ring(db, sample_project):
    a, b, c, d = (make_task(db, project_id=sample_project.id, title=t).id for t in "ABCD")
    graph.add_edge(db, a, b, graph.REL_DEPENDS_ON)
    graph.add_edge(db, b, c, graph.REL_DEPENDS_ON)
    db.add(Edge(source_id=c, target_id=a, rel_type=graph.REL_DEPENDS_ON))
    db.flush()
    assert graph.waits_on(db, a, c)
    assert graph.waits_on(db, a, a)
    assert not graph.waits_on(db, a, d)
