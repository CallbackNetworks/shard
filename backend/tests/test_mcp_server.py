"""Tests for MCP server tool implementations, resources, and prompts.

All HTTP calls are mocked via httpx — no backend required.
"""

import json
from unittest.mock import AsyncMock, patch

import httpx
import pytest
from mcp.server.mcpserver.exceptions import ResourceNotFoundError, ToolError

from app.mcp_server import server as mcp_server

# ── Helpers ─────────────────────────────────────────────────────────


def _mock_response(status_code=200, json_data=None, text=""):
    """Create a mock httpx.Response."""
    resp = AsyncMock(spec=httpx.Response)
    resp.status_code = status_code
    resp.text = text or json.dumps(json_data or {})
    resp.json = lambda: json_data if json_data is not None else {}
    return resp


def _patch_client(method, response):
    """Patch httpx.AsyncClient to return a mock response for the given HTTP method."""
    client = AsyncMock()
    getattr(client, method).return_value = response
    client.__aenter__ = AsyncMock(return_value=client)
    client.__aexit__ = AsyncMock(return_value=False)
    return patch("app.mcp_server.server.httpx.AsyncClient", return_value=client)


async def _call(tool_name, arguments=None):
    """Call a tool through the real registry and return the text result.

    Goes through ``mcp.call_tool`` rather than a module-level dispatch function:
    after ADR-0077 there is no dispatch to call: the registry the SDK builds from
    the decorators *is* the thing under test, so this exercises argument
    validation and routing too, not just the implementation behind them.
    """
    result = await mcp_server.mcp.call_tool(tool_name, arguments or {})
    assert len(result.content) == 1
    return result.content[0].text


# ── Tool: get_summary ───────────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_summary():
    data = {"total_projects": 3, "active_projects": 2, "total_tasks": 15}
    with _patch_client("get", _mock_response(json_data=data)):
        text = await _call("get_summary")
    parsed = json.loads(text)
    assert parsed["total_projects"] == 3


@pytest.mark.asyncio
async def test_get_summary_error():
    with _patch_client("get", _mock_response(status_code=500, text="Internal Server Error")):
        text = await _call("get_summary")
    assert "Error 500" in text


# ── Tool: list_tasks ────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_list_tasks():
    tasks = [{"id": "t1", "title": "Task 1"}, {"id": "t2", "title": "Task 2"}]
    with _patch_client("get", _mock_response(json_data=tasks)):
        text = await _call("list_tasks", {"project_id": "p1"})
    parsed = json.loads(text)
    assert len(parsed) == 2


@pytest.mark.asyncio
async def test_list_tasks_with_filters():
    tasks = [{"id": "t1", "title": "Done task", "status": "done"}]
    with _patch_client("get", _mock_response(json_data=tasks)) as mock_cls:
        await _call("list_tasks", {"project_id": "p1", "status": "done", "priority": "high"})
        client = mock_cls.return_value
        call_args = client.get.call_args
        assert call_args[1]["params"]["status_filter"] == "done"
        assert call_args[1]["params"]["priority"] == "high"


# ── Tool: create_task ───────────────────────────────────────────────


@pytest.mark.asyncio
async def test_create_task():
    created = {"id": "t3", "title": "New task", "priority": "high"}
    with _patch_client("post", _mock_response(json_data=created)) as mock_cls:
        text = await _call(
            "create_task",
            {
                "project_id": "p1",
                "title": "New task",
                "priority": "high",
                "description": "Some desc",
                "assignee": "alice",
                "due_date": "2026-07-01",
            },
        )
        client = mock_cls.return_value
        body = client.post.call_args[1]["json"]
        assert body["title"] == "New task"
        assert body["assignee"] == "alice"
        assert body["due_date"] == "2026-07-01"
    parsed = json.loads(text)
    assert parsed["id"] == "t3"


@pytest.mark.asyncio
async def test_create_task_minimal():
    created = {"id": "t4", "title": "Minimal", "priority": "medium"}
    with _patch_client("post", _mock_response(json_data=created)):
        text = await _call("create_task", {"project_id": "p1", "title": "Minimal"})
    parsed = json.loads(text)
    assert parsed["title"] == "Minimal"


# ── Tool: update_task ───────────────────────────────────────────────


@pytest.mark.asyncio
async def test_update_task():
    updated = {"id": "t1", "status": "done"}
    with _patch_client("patch", _mock_response(json_data=updated)) as mock_cls:
        text = await _call("update_task", {"project_id": "p1", "task_id": "t1", "status": "done"})
        client = mock_cls.return_value
        body = client.patch.call_args[1]["json"]
        assert body["status"] == "done"
    parsed = json.loads(text)
    assert parsed["status"] == "done"


@pytest.mark.asyncio
async def test_update_task_assign_to_me_lets_the_server_resolve_the_key():
    with _patch_client("patch", _mock_response(json_data={"id": "t1"})) as mock_cls:
        await _call("update_task", {"project_id": "p1", "task_id": "t1", "assign_to_me": True})
        assert mock_cls.return_value.patch.call_args[1]["json"] == {"assigned_agent_key_id": "me"}
    with _patch_client("patch", _mock_response(json_data={"id": "t1"})) as mock_cls:
        await _call("update_task", {"project_id": "p1", "task_id": "t1", "assign_to_me": False})
        assert mock_cls.return_value.patch.call_args[1]["json"] == {"assigned_agent_key_id": None}


@pytest.mark.asyncio
async def test_create_decision_writes_a_decision_node():
    with _patch_client("post", _mock_response(json_data={"id": "d1"})) as mock_cls:
        await _call("create_decision", {"project_id": "p1", "name": "Use SQLite", "description": "why"})
        client = mock_cls.return_value
        assert client.post.call_args[0][0].endswith("/nodes")
        assert client.post.call_args[1]["json"] == {
            "type": "decision",
            "container_id": "p1",
            "title": "Use SQLite",
            "status": "proposed",
            "data": {"description": "why"},
        }


@pytest.mark.asyncio
async def test_get_next_up_and_whoami_read_their_endpoints():
    with _patch_client("get", _mock_response(json_data={"items": []})) as mock_cls:
        await _call("get_next_up", {"limit": 3})
        assert mock_cls.return_value.get.call_args[0][0].endswith("/next-up")
        assert mock_cls.return_value.get.call_args[1]["params"] == {"limit": 3}
    with _patch_client("get", _mock_response(json_data={"id": "k1"})) as mock_cls:
        await _call("whoami")
        assert mock_cls.return_value.get.call_args[0][0].endswith("/me")


@pytest.mark.asyncio
async def test_update_task_no_fields():
    text = await _call("update_task", {"project_id": "p1", "task_id": "t1"})
    assert "No fields to update" in text


# ── Tool: create_subtask ────────────────────────────────────────────


@pytest.mark.asyncio
async def test_create_subtask():
    sub = {"id": "t5", "title": "Sub", "parent_id": "t1"}
    with _patch_client("post", _mock_response(json_data=sub)) as mock_cls:
        text = await _call("create_subtask", {"project_id": "p1", "parent_task_id": "t1", "title": "Sub"})
        body = mock_cls.return_value.post.call_args[1]["json"]
        assert body["parent_id"] == "t1"
    parsed = json.loads(text)
    assert parsed["parent_id"] == "t1"


# ── Tool: manage_labels ────────────────────────────────────────────


@pytest.mark.asyncio
async def test_manage_labels_list():
    labels = [{"id": "l1", "name": "bug"}]
    with _patch_client("get", _mock_response(json_data=labels)):
        text = await _call("manage_labels", {"action": "list", "project_id": "p1"})
    parsed = json.loads(text)
    assert parsed[0]["name"] == "bug"


@pytest.mark.asyncio
async def test_manage_labels_list_no_project():
    """A missing required argument is refused before the tool body runs.

    The old dispatch read arguments with `.get()` and let the body return the
    string "project_id required for list action" as a *successful* result, even
    though the declared schema already marked it required. The schema is now
    enforced (ADR-0077), so the contract and the behaviour agree.
    """
    with pytest.raises(ToolError):
        await _call("manage_labels", {"action": "list"})


@pytest.mark.asyncio
async def test_manage_labels_add():
    with _patch_client("post", _mock_response(json_data={"status": "ok"})):
        text = await _call("manage_labels", {"action": "add", "project_id": "p1", "task_id": "t1", "label_id": "l1"})
    parsed = json.loads(text)
    assert parsed["status"] == "ok"


@pytest.mark.asyncio
async def test_manage_labels_add_missing_params():
    text = await _call("manage_labels", {"action": "add", "project_id": "p1"})
    assert "required" in text


@pytest.mark.asyncio
async def test_manage_labels_remove():
    with _patch_client("delete", _mock_response(status_code=204)):
        text = await _call("manage_labels", {"action": "remove", "project_id": "p1", "task_id": "t1", "label_id": "l1"})
    parsed = json.loads(text)
    assert parsed["status"] == "deleted"


@pytest.mark.asyncio
async def test_manage_labels_unknown_action():
    """A value outside the declared enum is refused, not answered."""
    with pytest.raises(ToolError):
        await _call("manage_labels", {"action": "rename", "project_id": "p1"})


# ── Tool: analyze_workload ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_analyze_workload_with_project():
    stats = {"total": 10, "done": 5}
    with _patch_client("get", _mock_response(json_data=stats)) as mock_cls:
        await _call("analyze_workload", {"project_id": "p1"})
        url = mock_cls.return_value.get.call_args[0][0]
        assert "/projects/p1/stats" in url


@pytest.mark.asyncio
async def test_analyze_workload_overview():
    overview = {"total_tasks": 50}
    with _patch_client("get", _mock_response(json_data=overview)) as mock_cls:
        await _call("analyze_workload", {})
        url = mock_cls.return_value.get.call_args[0][0]
        assert "/analytics/overview" in url


# ── Tool: search ────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_search():
    results = {"tasks": [{"id": "t1"}], "projects": []}
    with _patch_client("get", _mock_response(json_data=results)) as mock_cls:
        await _call("search", {"query": "deploy"})
        params = mock_cls.return_value.get.call_args[1]["params"]
        assert params["q"] == "deploy"


# ── Tool: get_activity ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_activity():
    activities = [{"id": "a1", "action": "task.created"}]
    with _patch_client("get", _mock_response(json_data=activities)) as mock_cls:
        await _call("get_activity", {"limit": 5})
        params = mock_cls.return_value.get.call_args[1]["params"]
        assert params["limit"] == 5


# ── Tool: add_comment ───────────────────────────────────────────────


@pytest.mark.asyncio
async def test_add_comment():
    comment = {"id": "c1", "body": "Nice work"}
    with _patch_client("post", _mock_response(json_data=comment)) as mock_cls:
        await _call("add_comment", {"project_id": "p1", "task_id": "t1", "body": "Nice work", "author": "bob"})
        body = mock_cls.return_value.post.call_args[1]["json"]
        assert body["body"] == "Nice work"
        assert body["author"] == "bob"


@pytest.mark.asyncio
async def test_add_comment_no_author():
    comment = {"id": "c2", "body": "Hello"}
    with _patch_client("post", _mock_response(json_data=comment)) as mock_cls:
        await _call("add_comment", {"project_id": "p1", "task_id": "t1", "body": "Hello"})
        body = mock_cls.return_value.post.call_args[1]["json"]
        assert "author" not in body


# ── Tool: list_comments ─────────────────────────────────────────────


@pytest.mark.asyncio
async def test_list_comments():
    comments = [{"id": "c1"}, {"id": "c2"}]
    with _patch_client("get", _mock_response(json_data=comments)):
        text = await _call("list_comments", {"project_id": "p1", "task_id": "t1"})
    parsed = json.loads(text)
    assert len(parsed) == 2


# ── Tool: manage_dependencies ───────────────────────────────────────


@pytest.mark.asyncio
async def test_manage_dependencies_list():
    deps = {"blocked_by": ["t2"], "blocking": []}
    with _patch_client("get", _mock_response(json_data=deps)):
        text = await _call("manage_dependencies", {"action": "list", "project_id": "p1", "task_id": "t1"})
    parsed = json.loads(text)
    assert "blocked_by" in parsed


@pytest.mark.asyncio
async def test_manage_dependencies_add():
    with _patch_client("post", _mock_response(json_data={"status": "ok"})):
        text = await _call(
            "manage_dependencies", {"action": "add", "project_id": "p1", "task_id": "t1", "depends_on_id": "t2"}
        )
    parsed = json.loads(text)
    assert parsed["status"] == "ok"


@pytest.mark.asyncio
async def test_manage_dependencies_add_missing_id():
    text = await _call("manage_dependencies", {"action": "add", "project_id": "p1", "task_id": "t1"})
    assert "depends_on_id required" in text


@pytest.mark.asyncio
async def test_manage_dependencies_remove():
    with _patch_client("delete", _mock_response(status_code=204)):
        text = await _call(
            "manage_dependencies", {"action": "remove", "project_id": "p1", "task_id": "t1", "depends_on_id": "t2"}
        )
    parsed = json.loads(text)
    assert parsed["status"] == "deleted"


@pytest.mark.asyncio
async def test_manage_dependencies_unknown_action():
    with pytest.raises(ToolError):
        await _call("manage_dependencies", {"action": "reorder", "project_id": "p1", "task_id": "t1"})


# ── Tool: get_notifications ─────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_notifications():
    notifs = [{"id": "n1", "type": "task.done"}]
    with _patch_client("get", _mock_response(json_data=notifs)) as mock_cls:
        await _call("get_notifications", {"unread_only": False, "limit": 10})
        params = mock_cls.return_value.get.call_args[1]["params"]
        assert params["unread_only"] == "false"
        assert params["limit"] == 10


# ── Tool: get_agent_context ─────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_agent_context():
    ctx = {"capabilities": ["tasks", "projects"], "instructions": "Be helpful"}
    with _patch_client("get", _mock_response(json_data=ctx)):
        text = await _call("get_agent_context")
    parsed = json.loads(text)
    assert "capabilities" in parsed


# ── Tool: report_progress ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_report_progress():
    result = {"status": "ok"}
    with _patch_client("post", _mock_response(json_data=result)) as mock_cls:
        await _call(
            "report_progress",
            {
                "project_id": "p1",
                "task_id": "t1",
                "progress_pct": 75,
                "agent_notes": "Almost done",
                "comment": "Update",
            },
        )
        body = mock_cls.return_value.post.call_args[1]["json"]
        assert body["progress_pct"] == 75
        assert body["agent_notes"] == "Almost done"
        assert body["comment"] == "Update"


@pytest.mark.asyncio
async def test_report_progress_partial():
    result = {"status": "ok"}
    with _patch_client("post", _mock_response(json_data=result)) as mock_cls:
        await _call("report_progress", {"project_id": "p1", "task_id": "t1", "progress_pct": 50})
        body = mock_cls.return_value.post.call_args[1]["json"]
        assert body["progress_pct"] == 50
        assert "agent_notes" not in body


# ── Tool: list_projects (new) ──────────────────────────────────────


@pytest.mark.asyncio
async def test_list_projects():
    projects = [{"id": "p1", "name": "Alpha"}, {"id": "p2", "name": "Beta"}]
    with _patch_client("get", _mock_response(json_data=projects)):
        text = await _call("list_projects", {})
    parsed = json.loads(text)
    assert len(parsed) == 2


@pytest.mark.asyncio
async def test_list_projects_with_status():
    projects = [{"id": "p1", "name": "Alpha", "status": "active"}]
    with _patch_client("get", _mock_response(json_data=projects)) as mock_cls:
        await _call("list_projects", {"status": "active"})
        params = mock_cls.return_value.get.call_args[1]["params"]
        assert params["status"] == "active"


# ── Tool: create_project (new) ─────────────────────────────────────


@pytest.mark.asyncio
async def test_create_project():
    project = {"id": "p3", "name": "Gamma", "description": "New project"}
    with _patch_client("post", _mock_response(json_data=project)) as mock_cls:
        text = await _call("create_project", {"name": "Gamma", "description": "New project"})
        body = mock_cls.return_value.post.call_args[1]["json"]
        # ADR-0042: create_project goes through the node surface (type/title/data).
        assert body["type"] == "project"
        assert body["title"] == "Gamma"
        assert body["data"]["description"] == "New project"
    parsed = json.loads(text)
    assert parsed["name"] == "Gamma"


@pytest.mark.asyncio
async def test_create_project_minimal():
    project = {"id": "p4", "name": "Delta"}
    with _patch_client("post", _mock_response(json_data=project)) as mock_cls:
        await _call("create_project", {"name": "Delta"})
        body = mock_cls.return_value.post.call_args[1]["json"]
        assert body["title"] == "Delta"
        assert "data" not in body


# ── Tool: delete_task (new) ────────────────────────────────────────


@pytest.mark.asyncio
async def test_delete_task():
    with _patch_client("delete", _mock_response(status_code=204)) as mock_cls:
        text = await _call("delete_task", {"project_id": "p1", "task_id": "t1"})
        url = mock_cls.return_value.delete.call_args[0][0]
        assert "/nodes/t1" in url
    parsed = json.loads(text)
    assert parsed["status"] == "deleted"


@pytest.mark.asyncio
async def test_delete_task_not_found():
    with _patch_client("delete", _mock_response(status_code=404, text="Not found")):
        text = await _call("delete_task", {"project_id": "p1", "task_id": "t999"})
    assert "Error 404" in text


# ── Unknown tool ────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_unknown_tool():
    """An unknown tool is an error, not a result whose text says "Unknown tool"."""
    with pytest.raises(ToolError):
        await _call("nonexistent_tool", {})


# ── Tool error handling ─────────────────────────────────────────────


@pytest.mark.asyncio
async def test_tool_exception_handling():
    """A failing tool reports failure.

    The catch-all used to turn any exception into the text "Tool error: ..." on
    an otherwise successful result — a failure a client could only detect by
    reading the prose. It now surfaces as an error (ADR-0077), the same
    distinction ADR-0051 drew for unrecognised webhook statuses.

    It names the tool and not the exception: since mcp 2.2 an unexpected exception's
    own text stays on the server, because it can carry internals (hosts, paths,
    query fragments) a remote client has no business reading. A refusal the tool
    means to send is a ToolError raised on purpose, and that keeps its message.
    """
    with patch("app.mcp_server.server._get_summary", side_effect=Exception("connection refused to 10.0.0.5")):
        with pytest.raises(ToolError, match="get_summary") as err:
            await _call("get_summary")
    assert "10.0.0.5" not in str(err.value)


# ── HTTP helper: _post 204 ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_post_204_returns_ok():
    with _patch_client("post", _mock_response(status_code=204)):
        result = await mcp_server._post("/some/path")
    assert result == {"status": "ok"}


# ── HTTP helper: _delete 204 ────────────────────────────────────────


@pytest.mark.asyncio
async def test_delete_204_returns_deleted():
    with _patch_client("delete", _mock_response(status_code=204)):
        result = await mcp_server._delete("/some/path")
    assert result == {"status": "deleted"}


# ── HTTP helper: error responses ────────────────────────────────────


@pytest.mark.asyncio
async def test_get_error_response():
    with _patch_client("get", _mock_response(status_code=403, text="Forbidden")):
        result = await mcp_server._get("/locked")
    assert result == "Error 403: Forbidden"


@pytest.mark.asyncio
async def test_patch_error_response():
    with _patch_client("patch", _mock_response(status_code=422, text="Validation error")):
        result = await mcp_server._patch("/bad", {"bad": "data"})
    assert result == "Error 422: Validation error"


# ── Tool: get_container_subtree ─────────────────────────────────────


@pytest.mark.asyncio
async def test_get_container_subtree():
    """ADR-0065: an agent can see the containers below a node, not just its own tasks."""
    data = {
        "id": "p1",
        "type": "project",
        "title": "Split work",
        "total_tasks": 8,
        "done_tasks": 3,
        "direct_task_count": 6,
        "child_container_count": 1,
        "children": [{"id": "a1", "type": "area", "title": "Nested area", "total_tasks": 2}],
    }
    with _patch_client("get", _mock_response(json_data=data)) as _:
        text = await _call("get_container_subtree", {"node_id": "p1"})
    parsed = json.loads(text)
    assert parsed["total_tasks"] == 8
    assert [c["title"] for c in parsed["children"]] == ["Nested area"]


@pytest.mark.asyncio
async def test_get_container_subtree_error():
    with _patch_client("get", _mock_response(status_code=404, text="node not found")):
        text = await _call("get_container_subtree", {"node_id": "nope"})
    assert "Error 404" in text


# ── Tools: node types (ADR-0079) ────────────────────────────────────


@pytest.mark.asyncio
async def test_list_node_types():
    with _patch_client("get", _mock_response(json_data=[{"key": "project", "roles": ["container"]}])):
        text = await _call("list_node_types", {})
    assert json.loads(text)[0]["key"] == "project"


@pytest.mark.asyncio
async def test_manage_types_create_node_type():
    config = {"key": "organization", "label": "Organization", "roles": ["container"]}
    with _patch_client("post", _mock_response(json_data=config)):
        text = await _call("manage_types", {"kind": "node", "action": "create", "config": config})
    assert json.loads(text)["key"] == "organization"


@pytest.mark.asyncio
async def test_manage_types_creates_an_edge_type_with_its_endpoints():
    """A relation with no endpoint declarations is the state ADR-0078 closed, and edge-type
    writes had no MCP path at all until ADR-0093."""
    config = {
        "key": "mentors",
        "label": "Mentors",
        "allowed_source": {"types": ["identity"]},
        "allowed_target": {"types": ["identity"]},
    }
    with _patch_client("post", _mock_response(json_data=config)) as patched:
        text = await _call("manage_types", {"kind": "edge", "action": "create", "config": config})
    assert json.loads(text)["key"] == "mentors"
    assert patched.return_value.post.await_args.args[0] == "/edge-types"


@pytest.mark.asyncio
async def test_manage_types_delete_targets_the_right_registry():
    with _patch_client("delete", _mock_response(status_code=204)) as patched:
        await _call("manage_types", {"kind": "node", "action": "delete", "key": "organization"})
    assert patched.return_value.delete.await_args.args[0] == "/node-types/organization"


@pytest.mark.asyncio
async def test_manage_types_create_without_a_config_costs_no_round_trip():
    text = await _call("manage_types", {"kind": "node", "action": "create"})
    assert "config" in text


# ── Tools: list_edge_types / manage_edges (ADR-0078) ────────────────


@pytest.mark.asyncio
async def test_list_edge_types():
    relations = {"relations": [{"key": "owns", "description": "Identity -> container"}]}
    with _patch_client("get", _mock_response(json_data=relations)):
        text = await _call("list_edge_types", {})
    assert json.loads(text)["relations"][0]["key"] == "owns"


@pytest.mark.asyncio
async def test_manage_edges_list():
    with _patch_client("get", _mock_response(json_data=[{"rel_type": "contains"}])):
        text = await _call("manage_edges", {"action": "list", "node_id": "n1"})
    assert json.loads(text)[0]["rel_type"] == "contains"


@pytest.mark.asyncio
async def test_manage_edges_add():
    with _patch_client("post", _mock_response(json_data={"rel_type": "owns"})):
        text = await _call("manage_edges", {"action": "add", "node_id": "i1", "target_id": "p1", "rel_type": "owns"})
    assert json.loads(text)["rel_type"] == "owns"


@pytest.mark.asyncio
async def test_manage_edges_add_without_a_relation_says_so():
    """The backend would refuse it anyway; failing here costs no round trip."""
    text = await _call("manage_edges", {"action": "add", "node_id": "i1", "target_id": "p1"})
    assert "rel_type" in text


@pytest.mark.asyncio
async def test_manage_edges_remove():
    with _patch_client("delete", _mock_response(status_code=204)):
        text = await _call("manage_edges", {"action": "remove", "node_id": "i1", "target_id": "p1", "rel_type": "owns"})
    assert json.loads(text)["status"] == "deleted"


# ── Tools: manage_webhook (ADR-0084) ────────────────────────────────


@pytest.mark.asyncio
async def test_manage_webhook_reveal():
    config = {"callback_token": "cb-1", "secret": "s3cret", "path": "/webhook/callback/cb-1"}
    with _patch_client("get", _mock_response(json_data=config)):
        text = await _call("manage_webhook", {"action": "reveal", "node_id": "t1"})
    # The whole point of the tool: the agent gets everything CI needs, in one call.
    assert json.loads(text)["path"] == "/webhook/callback/cb-1"
    assert json.loads(text)["secret"] == "s3cret"


@pytest.mark.asyncio
async def test_manage_webhook_rotate_secret():
    with _patch_client("post", _mock_response(json_data={"secret": "new-one"})):
        text = await _call("manage_webhook", {"action": "rotate_secret", "node_id": "t1"})
    assert json.loads(text)["secret"] == "new-one"


@pytest.mark.asyncio
async def test_manage_webhook_rotate_token():
    """A leaked *address* and a leaked *key* are different incidents (ADR-0085)."""
    with _patch_client("post", _mock_response(json_data={"callback_token": "cb-2"})):
        text = await _call("manage_webhook", {"action": "rotate_token", "node_id": "t1"})
    assert json.loads(text)["callback_token"] == "cb-2"


@pytest.mark.asyncio
async def test_manage_webhook_history():
    with _patch_client("get", _mock_response(json_data=[{"status": "success", "provider": "github"}])):
        text = await _call("manage_webhook", {"action": "history", "node_id": "t1"})
    assert json.loads(text)[0]["provider"] == "github"


# ── Tools: manage_settings, manage_backup (ADR-0091) ────────────────


@pytest.mark.asyncio
async def test_manage_settings_get():
    with _patch_client("get", _mock_response(json_data={"summary_hour": 8, "auth_mode": "password"})):
        text = await _call("manage_settings", {"action": "get"})
    assert json.loads(text)["summary_hour"] == 8


@pytest.mark.asyncio
async def test_manage_settings_bounds_precedes_a_guessed_write():
    """The vocabulary exists so a payload is composed, not guessed (ADR-0056)."""
    with _patch_client("get", _mock_response(json_data={"backup_hour": {"min": 0, "max": 23}})):
        text = await _call("manage_settings", {"action": "bounds"})
    assert json.loads(text)["backup_hour"]["max"] == 23


@pytest.mark.asyncio
async def test_manage_settings_update():
    with _patch_client("put", _mock_response(json_data={"summary_hour": 6})):
        text = await _call("manage_settings", {"action": "update", "settings": {"summary_hour": 6}})
    assert json.loads(text)["summary_hour"] == 6


@pytest.mark.asyncio
async def test_manage_settings_update_without_settings_costs_no_round_trip():
    text = await _call("manage_settings", {"action": "update"})
    assert "settings is required" in text


@pytest.mark.asyncio
async def test_manage_settings_rotate_ical_token():
    with _patch_client("post", _mock_response(json_data={"token": "new", "path": "/ical/all/new.ics"})):
        text = await _call("manage_settings", {"action": "rotate_ical_token"})
    assert json.loads(text)["path"] == "/ical/all/new.ics"


@pytest.mark.asyncio
async def test_manage_backup_status():
    payload = {"enabled": True, "hour": 3, "keep": 7, "backups": []}
    with _patch_client("get", _mock_response(json_data=payload)):
        text = await _call("manage_backup", {"action": "status"})
    assert json.loads(text)["keep"] == 7


@pytest.mark.asyncio
async def test_manage_backup_run():
    with _patch_client("post", _mock_response(json_data={"filename": "shard-backup-20260101-000000.zip"})):
        text = await _call("manage_backup", {"action": "run"})
    assert json.loads(text)["filename"].startswith("shard-backup-")


@pytest.mark.asyncio
async def test_manage_backup_restore_needs_a_filename():
    """The irreversible one refuses before it can reach the network."""
    text = await _call("manage_backup", {"action": "restore", "confirm": "replace"})
    assert "filename is required" in text


@pytest.mark.asyncio
async def test_manage_backup_restore_passes_the_confirmation_through():
    with _patch_client("post", _mock_response(json_data={"table_counts": {"nodes": 3}})) as patched:
        text = await _call(
            "manage_backup",
            {"action": "restore", "filename": "shard-backup-20260101-000000.zip", "confirm": "replace"},
        )
    assert json.loads(text)["table_counts"]["nodes"] == 3
    # The guard is the server's, so the tool must actually carry the confirmation to it.
    assert patched.return_value.post.await_args.kwargs["params"] == {"confirm": "replace"}


# ── Tools: import, publish, file, decisions, cycles (ADR-0092) ──────


@pytest.mark.asyncio
async def test_import_tasks_sends_the_sources_own_shape():
    payload = {"issues": [{"number": 7, "title": "Fix it", "state": "open"}]}
    with _patch_client("post", _mock_response(json_data={"imported": 1, "skipped": 0, "errors": []})) as patched:
        text = await _call("import_tasks", {"project_id": "p1", "source": "github", "payload": payload})
    assert json.loads(text)["imported"] == 1
    # The payload is passed through untouched — normalising it here would be a second mapping.
    assert patched.return_value.post.await_args.kwargs["json"] == payload


@pytest.mark.asyncio
async def test_import_tasks_reports_partial_success():
    """One bad row must not abandon the batch."""
    result = {"imported": 20, "skipped": 1, "errors": ["Issue '': title is required"]}
    with _patch_client("post", _mock_response(json_data=result)):
        text = await _call("import_tasks", {"project_id": "p1", "source": "linear", "payload": {"issues": []}})
    parsed = json.loads(text)
    assert parsed["imported"] == 20 and parsed["errors"]


@pytest.mark.asyncio
async def test_import_tasks_rejects_an_unknown_source():
    with pytest.raises(ToolError):
        await _call("import_tasks", {"project_id": "p1", "source": "jira", "payload": {}})


@pytest.mark.asyncio
async def test_create_external_issue():
    with _patch_client("post", _mock_response(json_data={"id": "t1", "external_url": "https://gh/1"})):
        text = await _call("create_external_issue", {"project_id": "p1", "task_id": "t1"})
    assert json.loads(text)["external_url"] == "https://gh/1"


@pytest.mark.asyncio
async def test_manage_unfiled_list():
    with _patch_client("get", _mock_response(json_data=[{"id": "t9", "title": "Homeless"}])):
        text = await _call("manage_unfiled", {"action": "list"})
    assert json.loads(text)[0]["id"] == "t9"


@pytest.mark.asyncio
async def test_manage_unfiled_file_needs_both_ends():
    text = await _call("manage_unfiled", {"action": "file", "task_id": "t9"})
    assert "project_id" in text


@pytest.mark.asyncio
async def test_manage_unfiled_file():
    with _patch_client("post", _mock_response(json_data={"id": "t9", "project_id": "p1"})):
        text = await _call("manage_unfiled", {"action": "file", "task_id": "t9", "project_id": "p1"})
    assert json.loads(text)["project_id"] == "p1"


@pytest.mark.asyncio
async def test_list_decisions():
    with _patch_client("get", _mock_response(json_data=[{"id": "d1", "name": "Use Postgres"}])):
        text = await _call("list_decisions", {"status": "accepted"})
    assert json.loads(text)[0]["name"] == "Use Postgres"


@pytest.mark.asyncio
async def test_export_decision_returns_markdown_not_json():
    """The body is a document; parsing it as JSON is how this one breaks."""
    resp = _mock_response(text="# Use Postgres\n\n## Status\nAccepted\n")
    with _patch_client("get", resp):
        text = await _call("export_decision", {"decision_id": "d1"})
    assert text.startswith("# Use Postgres")


@pytest.mark.asyncio
async def test_manage_cycles_duplicate():
    with _patch_client("post", _mock_response(json_data={"id": "c2", "name": "Sprint 4 (copy)"})):
        text = await _call("manage_cycles", {"action": "duplicate", "project_id": "p1", "cycle_id": "c1"})
    assert json.loads(text)["name"].endswith("(copy)")


@pytest.mark.asyncio
async def test_manage_cycles_list_and_get():
    with _patch_client("get", _mock_response(json_data=[{"id": "c1", "name": "Sprint 3"}])):
        text = await _call("manage_cycles", {"action": "list", "project_id": "p1"})
    assert json.loads(text)[0]["name"] == "Sprint 3"


@pytest.mark.asyncio
async def test_manage_cycles_compare_needs_both_sides():
    text = await _call("manage_cycles", {"action": "compare", "project_id": "p1", "cycle_id": "c1"})
    assert "compare_with" in text


@pytest.mark.asyncio
async def test_manage_cycles_compare():
    with _patch_client("get", _mock_response(json_data={"cycle_a": {}, "cycle_b": {}})) as patched:
        await _call(
            "manage_cycles",
            {"action": "compare", "project_id": "p1", "cycle_id": "c1", "compare_with": "c0"},
        )
    assert patched.return_value.get.await_args.kwargs["params"] == {"compare_with": "c0"}


# ── Tools: the registry catches up with /api/v1 (ADR-0093) ──────────


@pytest.mark.asyncio
async def test_get_analytics_routes_each_report_to_its_own_endpoint():
    with _patch_client("get", _mock_response(json_data={"points": []})) as patched:
        await _call("get_analytics", {"report": "velocity", "project_id": "p1"})
    assert patched.return_value.get.await_args.args[0] == "/analytics/velocity"

    with _patch_client("get", _mock_response(json_data={"pile": {}})) as patched:
        await _call("get_analytics", {"report": "work_history", "project_id": "p1"})
    assert patched.return_value.get.await_args.args[0] == "/analytics/work-history"
    assert patched.return_value.get.await_args.kwargs["params"] == {"project_id": "p1"}

    with _patch_client("get", _mock_response(json_data={"chain": []})) as patched:
        await _call("get_analytics", {"report": "critical_path", "project_id": "p1"})
    # The only report whose subject is a path segment rather than a query parameter.
    assert patched.return_value.get.await_args.args[0] == "/analytics/critical-path/p1"


@pytest.mark.asyncio
async def test_get_analytics_refuses_a_report_missing_its_subject():
    """A burndown without a cycle is not a burndown; failing here costs no round trip."""
    assert "cycle_id" in await _call("get_analytics", {"report": "burndown"})
    assert "project_id" in await _call("get_analytics", {"report": "critical_path"})
    assert "raw_estimate" in await _call("get_analytics", {"report": "estimate_suggestion"})


@pytest.mark.asyncio
async def test_get_analytics_rejects_an_unknown_report():
    with pytest.raises(ToolError):
        await _call("get_analytics", {"report": "vibes"})


@pytest.mark.asyncio
async def test_manage_recurrence_crud():
    rule = {"frequency": "weekly", "next_run_at": "2026-09-01T09:00:00Z"}
    with _patch_client("post", _mock_response(json_data=rule)):
        text = await _call(
            "manage_recurrence",
            {"action": "create", "project_id": "p1", "task_id": "t1", "config": rule},
        )
    assert json.loads(text)["frequency"] == "weekly"

    with _patch_client("delete", _mock_response(status_code=204)):
        text = await _call("manage_recurrence", {"action": "delete", "project_id": "p1", "task_id": "t1"})
    assert json.loads(text)["status"] == "deleted"


@pytest.mark.asyncio
async def test_manage_recurrence_create_without_config():
    text = await _call("manage_recurrence", {"action": "create", "project_id": "p1", "task_id": "t1"})
    assert "config is required" in text


@pytest.mark.asyncio
async def test_manage_templates_crud():
    with _patch_client("get", _mock_response(json_data=[{"id": "tpl1", "name": "Release checklist"}])):
        text = await _call("manage_templates", {"action": "list"})
    assert json.loads(text)[0]["name"] == "Release checklist"

    with _patch_client("patch", _mock_response(json_data={"id": "tpl1", "name": "Renamed"})):
        text = await _call(
            "manage_templates", {"action": "update", "template_id": "tpl1", "config": {"name": "Renamed"}}
        )
    assert json.loads(text)["name"] == "Renamed"


@pytest.mark.asyncio
async def test_manage_share_set_expiry_sends_an_explicit_null_to_clear():
    """Omitting the key would leave the expiry untouched; the clear has to be explicit."""
    with _patch_client("post", _mock_response(json_data={"ok": True})) as patched:
        await _call("manage_share", {"action": "set_expiry", "node_id": "n1"})
    assert patched.return_value.post.await_args.kwargs["json"] == {"expires_at": None}


@pytest.mark.asyncio
async def test_manage_share_pin_and_views():
    with _patch_client("post", _mock_response(json_data={"ok": True})):
        text = await _call("manage_share", {"action": "set_pin", "node_id": "n1", "config": {"pin": "4242"}})
    assert json.loads(text)["ok"] is True

    assert "pin" in await _call("manage_share", {"action": "set_pin", "node_id": "n1"})

    with _patch_client("get", _mock_response(json_data={"count": 12})):
        text = await _call("manage_share", {"action": "views", "node_id": "n1"})
    assert json.loads(text)["count"] == 12


@pytest.mark.asyncio
async def test_manage_notifications_clears_what_get_notifications_can_only_see():
    with _patch_client("post", _mock_response(json_data={"updated": 5})):
        text = await _call("manage_notifications", {"action": "read_all"})
    assert json.loads(text)["updated"] == 5

    assert "notification_id" in await _call("manage_notifications", {"action": "read"})


@pytest.mark.asyncio
async def test_transfer_tasks_round_trips_the_platforms_own_shape():
    exported = {"tasks": [{"title": "One"}]}
    with _patch_client("get", _mock_response(json_data=exported)):
        text = await _call("transfer_tasks", {"action": "export", "project_id": "p1"})
    assert json.loads(text)["tasks"][0]["title"] == "One"

    with _patch_client("post", _mock_response(json_data={"imported": 1})) as patched:
        await _call("transfer_tasks", {"action": "import", "project_id": "p2", "tasks": [{"title": "One"}]})
    assert patched.return_value.post.await_args.kwargs["json"] == {"tasks": [{"title": "One"}]}


@pytest.mark.asyncio
async def test_get_graph_map():
    with _patch_client("get", _mock_response(json_data={"nodes": [], "edges": []})) as patched:
        await _call("get_graph_map", {"types": "project,goal", "limit": 50})
    assert patched.return_value.get.await_args.kwargs["params"] == {"types": "project,goal", "limit": 50}


@pytest.mark.asyncio
async def test_manage_email_send_requires_every_part():
    text = await _call("manage_email", {"action": "send", "to": ["a@b.c"], "subject": "hi"})
    assert "body" in text

    with _patch_client("post", _mock_response(json_data={"sent": True})):
        text = await _call("manage_email", {"action": "send", "to": ["a@b.c"], "subject": "hi", "body": "there"})
    assert json.loads(text)["sent"] is True


@pytest.mark.asyncio
async def test_manage_integration_reaches_health_and_retry_all():
    with _patch_client("get", _mock_response(json_data={"healthy": False})) as patched:
        await _call("manage_integration", {"action": "health", "integration_id": "i1"})
    assert patched.return_value.get.await_args.args[0] == "/integrations/i1/health"

    with _patch_client("post", _mock_response(json_data={"retried": 3})) as patched:
        await _call("manage_integration", {"action": "retry_all", "integration_id": "i1"})
    assert patched.return_value.post.await_args.args[0] == "/integrations/i1/retry-all"


@pytest.mark.asyncio
async def test_list_deliveries_can_fetch_one():
    with _patch_client("get", _mock_response(json_data={"id": "d1", "status": "failed"})) as patched:
        text = await _call("list_deliveries", {"delivery_id": "d1"})
    assert json.loads(text)["id"] == "d1"
    assert patched.return_value.get.await_args.args[0] == "/deliveries/d1"


@pytest.mark.asyncio
async def test_container_subtree_can_ask_for_the_board_half():
    with _patch_client("get", _mock_response(json_data=[])) as patched:
        await _call("get_container_subtree", {"node_id": "n1", "view": "tasks"})
    assert patched.return_value.get.await_args.args[0] == "/nodes/n1/contained-tasks"


# ── Tools: CI/CD triggers, integrations, deliveries, rules (ADR-0085) ──


@pytest.mark.asyncio
async def test_trigger_pipeline():
    with _patch_client("post", _mock_response(json_data={"success": True})):
        text = await _call(
            "trigger_pipeline",
            {"provider": "github", "config": {"repo": "o/r", "workflow_id": "ci.yml", "token": "t"}},
        )
    assert json.loads(text)["success"] is True


@pytest.mark.asyncio
async def test_trigger_pipeline_rejects_an_unknown_provider():
    with pytest.raises(ToolError):
        await _call("trigger_pipeline", {"provider": "teamcity", "config": {}})


@pytest.mark.asyncio
async def test_list_integrations_tool():
    with _patch_client("get", _mock_response(json_data=[{"name": "ci", "secret_set": True}])):
        text = await _call("list_integrations", {})
    # Credentials never come back, only the fact that one is set (ADR-0063).
    assert json.loads(text)[0]["secret_set"] is True


@pytest.mark.asyncio
async def test_manage_integration_create():
    with _patch_client("post", _mock_response(json_data={"id": "i1"})):
        text = await _call("manage_integration", {"action": "create", "config": {"name": "ci", "type": "webhook"}})
    assert json.loads(text)["id"] == "i1"


@pytest.mark.asyncio
async def test_manage_integration_create_without_config_says_so():
    text = await _call("manage_integration", {"action": "create"})
    assert "config" in text


@pytest.mark.asyncio
async def test_list_deliveries_tool():
    with _patch_client("get", _mock_response(json_data=[{"status": "failed"}])):
        text = await _call("list_deliveries", {"status": "failed"})
    assert json.loads(text)[0]["status"] == "failed"


@pytest.mark.asyncio
async def test_retry_delivery_tool():
    with _patch_client("post", _mock_response(json_data={"status": "success"})):
        text = await _call("retry_delivery", {"delivery_id": "d1"})
    assert json.loads(text)["status"] == "success"


@pytest.mark.asyncio
async def test_get_rule_vocabulary_tool():
    vocab = {"triggers": ["node.created"], "action_types": ["set_status"]}
    with _patch_client("get", _mock_response(json_data=vocab)):
        text = await _call("get_rule_vocabulary", {})
    assert "node.created" in json.loads(text)["triggers"]


@pytest.mark.asyncio
async def test_manage_workflow_rules_create():
    with _patch_client("post", _mock_response(json_data={"id": "r1"})):
        text = await _call(
            "manage_workflow_rules",
            {"action": "create", "config": {"name": "r", "trigger": "node.created", "actions": []}},
        )
    assert json.loads(text)["id"] == "r1"


@pytest.mark.asyncio
async def test_manage_workflow_rules_test_needs_a_subject():
    text = await _call("manage_workflow_rules", {"action": "test", "rule_id": "r1"})
    assert "node_id" in text


@pytest.mark.asyncio
async def test_manage_webhook_rejects_an_action_that_is_not_one():
    """An out-of-enum value is a protocol error, not a result whose text says 'error'
    (ADR-0077) — the enum comes from the signature, so there is nothing to keep in step."""
    with pytest.raises(ToolError):
        await _call("manage_webhook", {"action": "delete", "node_id": "t1"})


@pytest.mark.asyncio
async def test_manage_attachments_upload():
    with _patch_client("post", _mock_response(json_data={"id": "a1", "filename": "build.log"})):
        text = await _call(
            "manage_attachments",
            {
                "action": "upload",
                "project_id": "p1",
                "task_id": "t1",
                "filename": "build.log",
                "content_base64": "aGk=",
            },
        )
    assert json.loads(text)["filename"] == "build.log"


@pytest.mark.asyncio
async def test_manage_attachments_upload_without_bytes_says_so():
    text = await _call("manage_attachments", {"action": "upload", "project_id": "p1", "task_id": "t1"})
    assert "content_base64" in text


# ── MCP registry: list_tools ────────────────────────────────────────


@pytest.mark.asyncio
async def test_list_tools_count():
    tools = await mcp_server.mcp.list_tools()
    assert len(tools) == 57


@pytest.mark.asyncio
async def test_list_tools_names():
    tools = await mcp_server.mcp.list_tools()
    names = {t.name for t in tools}
    expected = {
        "get_summary",
        "list_tasks",
        "create_task",
        "update_task",
        "create_subtask",
        "manage_labels",
        "analyze_workload",
        "search",
        "get_activity",
        "add_comment",
        "list_comments",
        "manage_dependencies",
        "get_notifications",
        "get_agent_context",
        "report_progress",
        "list_projects",
        "create_project",
        "delete_task",
        "get_project_detail",
        "bulk_update_tasks",
        "get_container_subtree",
        # ADR-0078: edges had no tool at all, so an agent could only ever set the one
        # container_id a node was created with.
        "list_edge_types",
        "manage_edges",
        # ADR-0079: `type` is required on every node write and nothing listed the
        # legal values; creating a layer was a UI-only capability.
        "list_node_types",
        "manage_types",
        # ADR-0084: inbound CI/CD credentials were readable only from the internal API,
        # which in production sits behind the password gate — so no agent could reach it.
        "manage_webhook",
        # ADR-0085: the rest of what was browser-only. Triggering a build, the general form
        # of outbound integrations (not just the `/subscriptions` sugar over it), the
        # delivery log that tells you a webhook is silently failing, and the whole
        # automation layer — an agent could perform every write forever and never automate
        # one.
        "trigger_pipeline",
        "list_integrations",
        "manage_integration",
        "list_deliveries",
        "retry_delivery",
        "get_rule_vocabulary",
        "manage_workflow_rules",
        # ADR-0086: an agent's output is mostly files and it had nowhere to put one.
        "manage_attachments",
        # ADR-0091: the operational surface — how this instance behaves, and its backups.
        "manage_settings",
        "manage_backup",
        # ADR-0092: how work gets in, out and filed.
        "import_tasks",
        "create_external_issue",
        "manage_unfiled",
        "list_decisions",
        "create_decision",
        "get_next_up",
        "get_bulletin",
        "get_goals",
        "whoami",
        "export_decision",
        # ADR-0118: a decision is its own node type with relations of its own; supersession
        # and "what was decided about this work" had no tool because they had no data.
        "manage_decision_links",
        "manage_cycles",
        # ADR-0093: the MCP registry catches up with what /api/v1 already offers.
        "get_analytics",
        "manage_recurrence",
        "manage_templates",
        "manage_share",
        "manage_notifications",
        "transfer_tasks",
        "get_graph_map",
        "get_ancestry",
        "manage_email",
    }
    assert names == expected


# ── MCP registry: list_resources ────────────────────────────────────


@pytest.mark.asyncio
async def test_list_resources():
    resources = await mcp_server.mcp.list_resources()
    assert len(resources) == 4
    uris = {str(r.uri) for r in resources}
    assert "todo://summary" in uris
    assert "todo://activity" in uris
    assert "todo://notifications" in uris
    assert "todo://agent-context" in uris


# ── MCP registry: list_resource_templates ───────────────────────────


@pytest.mark.asyncio
async def test_list_resource_templates():
    templates = await mcp_server.mcp.list_resource_templates()
    assert len(templates) == 1
    assert "project_id" in templates[0].uri_template


# ── MCP: read_resource ──────────────────────────────────────────────


@pytest.mark.asyncio
async def test_read_resource_summary():
    data = {"total_projects": 2}
    with _patch_client("get", _mock_response(json_data=data)):
        result = list(await mcp_server.mcp.read_resource("todo://summary"))
    assert len(result) == 1
    parsed = json.loads(result[0].content)
    assert parsed["total_projects"] == 2


@pytest.mark.asyncio
async def test_read_resource_project():
    data = {"id": "p1", "name": "Test", "tasks": []}
    with _patch_client("get", _mock_response(json_data=data)):
        result = list(await mcp_server.mcp.read_resource("todo://projects/p1"))
    parsed = json.loads(result[0].content)
    assert parsed["id"] == "p1"


@pytest.mark.asyncio
async def test_read_resource_unknown():
    """An unregistered URI is an error, not a resource whose body says "error".

    The hand-rolled reader fell through to `{"error": ...}` with a 200-shaped
    result, so a client had to parse the body to find out the read failed.
    The registry raises instead (ADR-0077).
    """
    with pytest.raises(ResourceNotFoundError):
        await mcp_server.mcp.read_resource("todo://nope")


# ── MCP: list_prompts ───────────────────────────────────────────────


@pytest.mark.asyncio
async def test_list_prompts():
    prompts = await mcp_server.mcp.list_prompts()
    assert len(prompts) == 4
    names = {p.name for p in prompts}
    assert names == {"plan-my-day", "project-review", "triage-inbox", "weekly-summary"}


# ── MCP: get_prompt ─────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_get_prompt_plan_my_day():
    result = await mcp_server.mcp.get_prompt("plan-my-day")
    assert len(result.messages) == 1
    assert "overdue" in result.messages[0].content.text.lower()


@pytest.mark.asyncio
async def test_get_prompt_project_review():
    result = await mcp_server.mcp.get_prompt("project-review", {"project_name": "Alpha"})
    assert "Alpha" in result.messages[0].content.text


@pytest.mark.asyncio
async def test_get_prompt_unknown():
    """An unregistered prompt raises rather than returning a prompt that says so."""
    with pytest.raises(ValueError, match="Unknown prompt"):
        await mcp_server.mcp.get_prompt("nonexistent-prompt")


# ── HTTP client config ──────────────────────────────────────────────
# The client bakes in the /api/v1 base URL and auth/content headers, so relative
# tool paths ("/projects", "/nodes/{id}") resolve against it.


def test_client_base_url():
    client = mcp_server._get_client()
    assert str(client.base_url).rstrip("/") == f"{mcp_server.API_BASE_URL}/api/v1"


def test_client_headers_include_api_key():
    client = mcp_server._get_client()
    assert "X-API-Key" in client.headers
    assert client.headers["Content-Type"] == "application/json"


# ── HTTP transport (ADR-0076) ────────────────────────────────────────


def test_http_app_refuses_to_start_without_a_token(monkeypatch):
    """An HTTP MCP endpoint without a token publishes every tool to anyone who can reach it.

    Over stdio the client owns the process; over HTTP the door is open to the network, and
    each tool acts with the server's own API key. The check used to be ``if http_token:``,
    so an unset variable meant no check at all — the shape ADR-0060 removed from webhook
    signatures. Refusing to boot is the only state that cannot be reached by forgetting.
    """
    monkeypatch.delenv("MCP_HTTP_TOKEN", raising=False)
    with pytest.raises(SystemExit) as exc:
        mcp_server.create_http_app()
    assert "MCP_HTTP_TOKEN" in str(exc.value)

    monkeypatch.setenv("MCP_HTTP_TOKEN", "")
    with pytest.raises(SystemExit):
        mcp_server.create_http_app()


@pytest.mark.asyncio
async def test_http_endpoint_rejects_wrong_and_missing_tokens(monkeypatch):
    """Every unauthenticated shape is refused, and the right token gets past the check."""
    from starlette.testclient import TestClient

    monkeypatch.setenv("MCP_HTTP_TOKEN", "s3cret-token")
    transport = mcp_server.create_http_app()

    with TestClient(mcp_server.create_standalone_app(transport)) as client:
        for headers in (
            {},
            {"Authorization": "Bearer wrong-token"},
            {"Authorization": "Bearer "},
            {"Authorization": "s3cret-token"},  # right token, no scheme: still refused
            {"Authorization": "Basic s3cret-token"},
        ):
            r = client.post("/mcp", json={}, headers=headers)
            assert r.status_code == 401, headers
            assert r.json() == {"error": "Unauthorized"}

        # The right token gets past the guard, in either casing of the scheme (RFC 7235).
        # What the MCP session layer then makes of the request is its own business — the
        # assertion is only that the door opened.
        for scheme in ("Bearer", "bearer"):
            r = client.post(
                "/mcp",
                json={},
                headers={
                    "Authorization": f"{scheme} s3cret-token",
                    "Accept": "application/json, text/event-stream",
                },
            )
            assert r.status_code != 401, scheme


# ── Mounted in the backend process (ADR-0080) ────────────────────────


def _mounted_app(transport, *, with_lifespan=True):
    """A host that mounts the transport the way `app.main` does.

    The host is built by hand rather than by reloading `app.main`, because what is
    under test is the *shape* of a host — a route plus a lifespan the host enters
    itself — and reloading the real module would test the import machinery instead.
    The route comes from `mcp_route`, though: mounting a hand-copied `Route` here
    would let this test keep passing against a shape production no longer uses.

    `with_lifespan=False` builds the host that forgot to start the session manager.
    """
    from contextlib import asynccontextmanager

    from fastapi import FastAPI

    @asynccontextmanager
    async def lifespan(app):
        async with transport.lifespan():
            yield

    host = FastAPI(lifespan=lifespan) if with_lifespan else FastAPI()
    host.router.routes.append(mcp_server.mcp_route(transport))
    return host


def test_the_guard_is_mounted_as_an_asgi_app_not_a_handler(monkeypatch):
    """`Route` must hand the request to the guard, not call it as `func(request)`.

    `starlette.routing.Route` asks `inspect.isfunction` and wraps a function as
    `func(request) -> response`. The session manager writes its own response, so a
    function endpoint would leave Starlette waiting for a `Response` that never
    comes. Turning `BearerGuard` back into a closure fails here rather than in
    production, where the symptom is a hung MCP client.
    """
    from starlette.routing import Route

    monkeypatch.setenv("MCP_HTTP_TOKEN", "s3cret-token")
    transport = mcp_server.create_http_app()

    assert Route("/mcp", endpoint=transport).app is transport


def test_mounted_endpoint_refuses_unauthenticated_and_completes_a_handshake(monkeypatch):
    """The door still guards it when the host is the backend, and the transport works."""
    from starlette.testclient import TestClient

    monkeypatch.setenv("MCP_HTTP_TOKEN", "s3cret-token")
    transport = mcp_server.create_http_app()

    with TestClient(_mounted_app(transport)) as client:
        assert client.post("/mcp", json={}).status_code == 401

        r = client.post(
            "/mcp",
            headers={
                "Authorization": "bearer s3cret-token",
                "Accept": "application/json, text/event-stream",
            },
            json={
                "jsonrpc": "2.0",
                "id": 1,
                "method": "initialize",
                "params": {
                    "protocolVersion": "2025-11-25",
                    "capabilities": {},
                    "clientInfo": {"name": "test", "version": "1"},
                },
            },
        )
        assert r.status_code == 200
        assert '"serverInfo"' in r.text and '"shard"' in r.text


def test_a_host_that_skips_the_lifespan_serves_a_broken_endpoint(monkeypatch):
    """Negative control: forgetting the lifespan is a runtime failure, not a startup one.

    A route endpoint never sees a lifespan scope, so the session manager the SDK
    starts there is only running if the host entered `transport.lifespan()`. Without
    it the app boots clean and every authenticated call fails — the shape worth
    pinning, because the symptom appears nowhere near the omission.
    """
    from starlette.testclient import TestClient

    monkeypatch.setenv("MCP_HTTP_TOKEN", "s3cret-token")
    transport = mcp_server.create_http_app()

    # Same mount as every other host; the only difference is the lifespan nobody entered.
    host = _mounted_app(transport, with_lifespan=False)

    with TestClient(host, raise_server_exceptions=False) as client:
        # The guard still answers — it is the transport behind it that is not running.
        assert client.post("/mcp", json={}).status_code == 401
        r = client.post(
            "/mcp",
            headers={
                "Authorization": "bearer s3cret-token",
                "Accept": "application/json, text/event-stream",
            },
            json={"jsonrpc": "2.0", "id": 1, "method": "initialize", "params": {}},
        )
        assert r.status_code >= 500


def test_the_backend_mcp_route_follows_the_token(client):
    """The route exists exactly when a token configures it, and never unguarded.

    ADR-0076's rule — never a half-configured public endpoint — moves from "the
    deploy does not generate the service" to "the app does not register the route".
    Asserted as the rule rather than as one environment's answer: CI has no token
    and a developer's `.env` may well have one, and a test that only passes in the
    first is a test that fails for the wrong reason in the second.
    """
    from app import main

    status = client.post("/mcp", json={}).status_code
    if main._mcp_transport is None:
        # Absent, not broken: a 502 would mean the path exists with nothing behind it.
        assert status == 404
    else:
        assert status == 401


def test_mcp_bypasses_the_spa_password_gate(client, monkeypatch):
    """An MCP client has no browser session to offer, and its own token to present.

    Distinguished by *body*, not status: the SPA gate and the MCP door both answer
    401, so a status assertion alone would pass even if the gate had swallowed the
    request. `{"detail": ...}` is the gate; `{"error": ...}` is the door.
    """
    from app.routers import auth as auth_mod

    monkeypatch.setattr(auth_mod, "auth_enabled", lambda: True)

    r = client.post("/mcp", json={})
    assert r.status_code in (404, 401)
    if r.status_code == 401:
        assert r.json() == {"error": "Unauthorized"}

    gated = client.get("/api/projects")
    assert gated.status_code == 401
    assert gated.json() == {"detail": "Unauthorized"}
