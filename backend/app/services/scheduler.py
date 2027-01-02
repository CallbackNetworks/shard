"""
Background scheduler — due date reminders + recurring task generation + daily summary.
Runs as an asyncio task in the FastAPI lifespan. Ticks every hour.
"""

import asyncio
import logging
import os
import uuid
from datetime import datetime, timedelta

from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import ActivityLog, Integration, Node, RecurrenceRule, UserPreference, WebhookDelivery, now_utc
from app.services import backup as backup_service
from app.services import email_sender, graph
from app.services.activity import log_activity
from app.services.datetimes import ensure_aware
from app.services.delivery_admin import TEST_EVENT
from app.services.notifier import fire_notifications, resend_cut, retry_delivery
from app.services.runtime_settings import get_system_settings
from app.services.task_mutations import AgentKeyError, finalize_task_create, validate_agent_key

logger = logging.getLogger(__name__)

CHECK_INTERVAL_SECONDS = 3600  # every hour


# Shared with issue_sync and analytics_admin — see services/datetimes.
_ensure_aware = ensure_aware


# Once-per-day/week dedup markers, persisted in the user_preferences KV table
# so a process restart cannot cause duplicate summary emails or backups.
STATE_KEY = "scheduler-state"


def _get_state(db: Session) -> dict:
    pref = db.query(UserPreference).filter(UserPreference.key == STATE_KEY).first()
    return dict(pref.value) if pref and isinstance(pref.value, dict) else {}


def _set_state(db: Session, key: str, value: str) -> None:
    pref = db.query(UserPreference).filter(UserPreference.key == STATE_KEY).first()
    if pref:
        state = dict(pref.value) if isinstance(pref.value, dict) else {}
        state[key] = value
        pref.value = state
    else:
        db.add(UserPreference(key=STATE_KEY, value={key: value}))
    db.commit()


async def _check_and_fire(db: Session) -> None:
    settings = get_system_settings(db)
    now = now_utc()
    due_soon_cutoff = now + timedelta(hours=settings["due_soon_window_hours"])
    cooldown_cutoff = now - timedelta(hours=settings["reminder_cooldown_hours"])

    # reminder_sent_at lives in node.data (JSON, not indexable) so filter it in
    # Python after the hot-column query (ADR-0033, node-only tasks).
    candidate_nodes = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            Node.due_date != None,
            graph.open_status_clause(),
            Node.due_date <= due_soon_cutoff,
        )
        .all()
    )
    tasks = []
    for node in candidate_nodes:
        view = graph.task_view(node, db)
        reminder = view.reminder_sent_at
        if reminder is None or _ensure_aware(reminder) < cooldown_cutoff:
            tasks.append(view)

    for task in tasks:
        event = "task.overdue" if _ensure_aware(task.due_date) < now else "task.due_soon"
        try:
            await fire_notifications(db, task, event, source="scheduler")
            graph.update_task(db, task.id, reminder_sent_at=now)
            db.commit()
            logger.info("Sent %s reminder for task '%s'", event, task.title)
        except Exception as exc:
            logger.warning("Failed to fire %s for task %s: %s", event, task.id, exc)


def _compute_next_run(rule: RecurrenceRule, from_time: datetime) -> datetime:
    """Compute the next scheduled run after from_time."""
    if rule.frequency == "daily":
        return from_time + timedelta(days=1)
    elif rule.frequency == "interval":
        return from_time + timedelta(days=rule.interval_value)
    elif rule.frequency == "weekly":
        return from_time + timedelta(weeks=1)
    elif rule.frequency == "monthly":
        # Advance by roughly one month
        month = from_time.month + 1
        year = from_time.year + (month - 1) // 12
        month = ((month - 1) % 12) + 1
        day = rule.day_of_month or from_time.day
        import calendar

        max_day = calendar.monthrange(year, month)[1]
        day = min(day, max_day)
        return from_time.replace(year=year, month=month, day=day)
    return from_time + timedelta(days=1)


async def _check_recurring(db: Session) -> None:
    now = now_utc()
    rules = (
        db.query(RecurrenceRule)
        .filter(
            RecurrenceRule.active == True,
            RecurrenceRule.next_run_at <= now,
        )
        .all()
    )

    for rule in rules:
        # Skip if past end_date
        if rule.end_date and now > _ensure_aware(rule.end_date):
            logger.debug("Skipping expired recurrence rule %s", rule.id)
            continue

        template = graph.get_task(db, rule.template_task_id)
        if not template:
            continue

        try:
            template_project_id = graph.project_id_of_task(db, template.id)
            # Clone the template task. ``assigned_agent_key_id`` travels with the copy
            # (ADR-0149): the free-text ``assignee`` was carried and the agent one was
            # not, so a schedule aimed at an agent produced work aimed at nobody --
            # every generated copy arrived unassigned while the template still named
            # its agent, which is the one state this design says cannot happen.
            # A key revoked since the rule was written is dropped rather than copied
            # forward: an id pointing at nothing reads as an assignment on every
            # surface that shows one.
            agent_key_id = template.assigned_agent_key_id
            if agent_key_id:
                try:
                    validate_agent_key(db, agent_key_id)
                except AgentKeyError as exc:
                    logger.warning(
                        "Recurrence rule %s names agent key %s, which is not usable (%s); "
                        "the generated task is unassigned",
                        rule.id,
                        agent_key_id,
                        exc,
                    )
                    agent_key_id = None
            new_task = graph.create_task(
                db,
                project_id=template_project_id,
                parent_id=None,
                title=template.title,
                description=template.description,
                status="todo",
                priority=template.priority,
                assignee=template.assignee,
                assigned_agent_key_id=agent_key_id,
                callback_token=str(uuid.uuid4()),
            )

            rule.last_run_at = now
            rule.next_run_at = _compute_next_run(rule, now)

            log_activity(
                db,
                action="task.recurred",
                project_id=template_project_id,
                task_id=new_task.id,
                actor="scheduler",
                detail=f"Recurring task created from template '{template.title}'",
                meta={"template_task_id": template.id, "rule_id": rule.id},
            )
            # A recurring task is a task like any other: it must run the same
            # pipeline (rules, notifications, broadcast) as a hand-created one.
            # This also commits the rule advance and the task.recurred entry.
            await finalize_task_create(
                db,
                new_task.id,
                actor="scheduler",
                source="recurrence",
                project_id=template_project_id,
                activity_meta={"template_task_id": template.id, "rule_id": rule.id},
            )
            logger.info("Created recurring task '%s' from template %s", new_task.title, template.id)
        except Exception as exc:
            logger.warning("Failed to process recurrence rule %s: %s", rule.id, exc)
            db.rollback()


async def _retry_failed_webhooks(db: Session) -> None:
    now = now_utc()
    deliveries = (
        db.query(WebhookDelivery)
        .filter(
            WebhookDelivery.status == "failed",
            # A test is asked once (ADR-0190); rows from before that rule may still be waiting.
            WebhookDelivery.event != TEST_EVENT,
            WebhookDelivery.next_retry_at <= now,
        )
        .all()
    )
    for delivery in deliveries:
        try:
            await retry_delivery(db, delivery)
        except Exception as exc:
            logger.warning("Retry failed for delivery %s: %s", delivery.id, exc)


DIGEST_DAY = int(os.getenv("DIGEST_DAY", "1"))  # Day of week for weekly digest (0=Mon, 6=Sun), default Monday


async def _run_daily_backup(db: Session) -> None:
    """Write a full backup archive once per day at/after the configured hour."""
    now = now_utc()
    today_str = now.strftime("%Y-%m-%d")
    settings = get_system_settings(db)
    if (
        not settings["backup_enabled"]
        or _get_state(db).get("last_backup_date") == today_str
        or now.hour < settings["backup_hour"]
    ):
        return
    _set_state(db, "last_backup_date", today_str)
    try:
        backup_service.write_backup(db)
        backup_service.prune_backups(settings["backup_keep"])
    except Exception as exc:
        logger.error("Daily backup failed: %s", exc)


async def _send_daily_summary(db: Session) -> None:
    """Generate and send a daily summary email to all email-type integrations."""
    now = now_utc()
    today_str = now.strftime("%Y-%m-%d")
    summary_hour = get_system_settings(db)["summary_hour"]

    # Only send once per day, at or after the configured hour
    if _get_state(db).get("last_summary_date") == today_str or now.hour < summary_hour:
        return
    _set_state(db, "last_summary_date", today_str)

    # Gather data
    projects = graph.all_projects(db, status="active")
    if not projects:
        return

    overdue_tasks = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            *graph.overdue_clause(now),
        )
        .all()
    )

    due_today = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            Node.due_date >= now.replace(hour=0, minute=0, second=0),
            Node.due_date <= now.replace(hour=23, minute=59, second=59),
            graph.open_status_clause(),
        )
        .all()
    )

    in_progress = (
        db.query(Node)
        .filter(graph.task_type_filter(db), Node.status == "in_progress", graph.top_level_task_filter(db))
        .all()
    )

    # Yesterday's completions
    yesterday = now - timedelta(days=1)
    completed_yesterday = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            Node.status == "done",
            Node.updated_at >= yesterday.replace(hour=0, minute=0, second=0),
            Node.updated_at <= yesterday.replace(hour=23, minute=59, second=59),
        )
        .all()
    )

    # Build summary
    project_summaries = []
    for p in projects:
        p_tasks = graph.subtree_task_views(db, p.id)
        sub = graph.subtask_ids_among(db, [t.id for t in p_tasks])
        total = sum(1 for t in p_tasks if t.id not in sub)
        done = sum(1 for t in p_tasks if t.status == "done" and t.id not in sub)
        pct = round(done / total * 100) if total else 0
        project_summaries.append(f"<li><strong>{p.name}</strong>: {done}/{total} done ({pct}%)</li>")

    overdue_items = [f"<li>{t.title} (due {t.due_date.strftime('%b %d')})</li>" for t in overdue_tasks[:10]]
    due_today_items = [f"<li>{t.title}</li>" for t in due_today[:10]]
    in_progress_items = [f"<li>{t.title}</li>" for t in in_progress[:10]]
    completed_items = [f"<li>{t.title}</li>" for t in completed_yesterday[:10]]

    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background: #5e6ad2; color: white; padding: 20px 24px; border-radius: 12px 12px 0 0;">
        <h2 style="margin: 0; font-size: 18px;">Daily Summary — {now.strftime("%B %d, %Y")}</h2>
      </div>
      <div style="border: 1px solid #e5e7eb; border-top: none; padding: 24px; border-radius: 0 0 12px 12px;">
        <h3 style="color: #374151; margin: 0 0 8px;">Projects</h3>
        <ul style="margin: 0 0 16px; padding-left: 20px; color: #4b5563;">{"".join(project_summaries)}</ul>

        {"<h3 style='color: #dc2626; margin: 0 0 8px;'>⚠ Overdue (" + str(len(overdue_tasks)) + ")</h3><ul style='margin: 0 0 16px; padding-left: 20px; color: #dc2626;'>" + "".join(overdue_items) + "</ul>" if overdue_items else ""}

        {"<h3 style='color: #d97706; margin: 0 0 8px;'>Due Today (" + str(len(due_today)) + ")</h3><ul style='margin: 0 0 16px; padding-left: 20px; color: #92400e;'>" + "".join(due_today_items) + "</ul>" if due_today_items else ""}

        {"<h3 style='color: #2563eb; margin: 0 0 8px;'>In Progress (" + str(len(in_progress)) + ")</h3><ul style='margin: 0 0 16px; padding-left: 20px; color: #4b5563;'>" + "".join(in_progress_items) + "</ul>" if in_progress_items else ""}

        {"<h3 style='color: #16a34a; margin: 0 0 8px;'>Completed Yesterday (" + str(len(completed_yesterday)) + ")</h3><ul style='margin: 0 0 16px; padding-left: 20px; color: #4b5563;'>" + "".join(completed_items) + "</ul>" if completed_items else "<p style='color: #9ca3af; font-size: 13px;'>No tasks completed yesterday.</p>"}
      </div>
      <p style="text-align: center; color: #9ca3af; font-size: 12px; margin-top: 16px;">Sent by Shard</p>
    </div>
    """

    subject = f"[Shard] Daily Summary — {now.strftime('%b %d')}"

    # Send to all email-type integrations
    integrations = (
        db.query(Integration)
        .filter(
            Integration.type == "email",
            Integration.active == True,
        )
        .all()
    )

    for intg in integrations:
        to_addrs = [addr.strip() for addr in (intg.email_to or "").split(",") if addr.strip()]
        if to_addrs:
            # smtplib is synchronous and connects with a 10s timeout, so calling it
            # bare here would block the event loop this tick runs on — and with it
            # every in-flight request in the worker (production runs one, ADR-0101).
            # notifier.py has always done it this way; the scheduler had not.
            await asyncio.to_thread(email_sender.send_email, to_addrs, subject, html)
            logger.info("Sent daily summary to %s", to_addrs)


async def _send_weekly_digest(db: Session) -> None:
    """Generate and send a weekly digest email to all email-type integrations."""
    now = now_utc()
    summary_hour = get_system_settings(db)["summary_hour"]

    # Only send on the configured day of the week, at or after the summary hour
    if now.weekday() != DIGEST_DAY or now.hour < summary_hour:
        return

    # Use ISO week identifier to ensure we only send once per week
    week_str = now.strftime("%Y-W%W")
    if _get_state(db).get("last_weekly_digest") == week_str:
        return
    _set_state(db, "last_weekly_digest", week_str)

    # Gather data for the past 7 days
    week_ago = now - timedelta(days=7)

    projects = graph.all_projects(db, status="active")
    if not projects:
        return

    # Tasks completed this week
    completed_this_week = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            Node.status == "done",
            Node.updated_at >= week_ago,
        )
        .all()
    )

    # Tasks created this week
    created_this_week = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            Node.created_at >= week_ago,
            graph.top_level_task_filter(db),
        )
        .all()
    )

    # Overdue count
    overdue_tasks = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            *graph.overdue_clause(now),
        )
        .all()
    )

    # Per-project progress bars and activity tracking. Resolve each week's task
    # project memberships once (edges, ADR-0032) to avoid per-project lookups.
    created_projects = graph.project_ids_map(db, [t.id for t in created_this_week])
    completed_projects = graph.project_ids_map(db, [t.id for t in completed_this_week])
    project_rows = []
    project_activity = []
    for p in projects:
        p_tasks = graph.subtree_task_views(db, p.id)
        sub = graph.subtask_ids_among(db, [t.id for t in p_tasks])
        total = sum(1 for t in p_tasks if t.id not in sub)
        done = sum(1 for t in p_tasks if t.status == "done" and t.id not in sub)
        pct = round(done / total * 100) if total else 0
        # Text-based progress bar: 20 chars wide
        filled = round(pct / 5)
        bar = "=" * filled + "-" * (20 - filled)
        project_rows.append(
            f"<tr><td style='padding: 6px 12px;'><strong>{p.name}</strong></td>"
            f"<td style='padding: 6px 12px; font-family: monospace;'>[{bar}]</td>"
            f"<td style='padding: 6px 12px;'>{pct}% ({done}/{total})</td></tr>"
        )
        # Count task changes this week for top-5 ranking
        created_count = sum(1 for t in created_this_week if p.id in created_projects.get(t.id, []))
        completed_count = sum(1 for t in completed_this_week if p.id in completed_projects.get(t.id, []))
        change_count = created_count + completed_count
        if change_count > 0:
            project_activity.append((p.name, change_count, created_count, completed_count))

    # Top 5 most active projects
    project_activity.sort(key=lambda x: x[1], reverse=True)
    top_active = project_activity[:5]

    top_active_rows = []
    for name, _total_changes, created, completed in top_active:
        top_active_rows.append(f"<li><strong>{name}</strong> &mdash; {created} created, {completed} completed</li>")

    completed_items = [f"<li>{t.title}</li>" for t in completed_this_week[:15]]
    created_items = [f"<li>{t.title}</li>" for t in created_this_week[:15]]

    html = f"""
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Inter', sans-serif; max-width: 600px; margin: 0 auto;">
      <div style="background: #4338ca; color: white; padding: 20px 24px; border-radius: 12px 12px 0 0;">
        <h2 style="margin: 0; font-size: 18px;">Weekly Digest — {(now - timedelta(days=7)).strftime("%b %d")} to {now.strftime("%b %d, %Y")}</h2>
      </div>
      <div style="border: 1px solid #e5e7eb; border-top: none; padding: 24px; border-radius: 0 0 12px 12px;">

        <h3 style="color: #374151; margin: 0 0 8px;">Week at a Glance</h3>
        <table style="width: 100%; margin: 0 0 16px; font-size: 14px; color: #4b5563;">
          <tr>
            <td style="padding: 4px 0;"><strong>{len(completed_this_week)}</strong> tasks completed</td>
            <td style="padding: 4px 0;"><strong>{len(created_this_week)}</strong> tasks created</td>
            <td style="padding: 4px 0; color: #dc2626;"><strong>{len(overdue_tasks)}</strong> overdue</td>
          </tr>
        </table>

        <h3 style="color: #374151; margin: 0 0 8px;">Project Progress</h3>
        <table style="width: 100%; margin: 0 0 16px; font-size: 13px; color: #4b5563; border-collapse: collapse;">
          {"".join(project_rows)}
        </table>

        {"<h3 style='color: #2563eb; margin: 0 0 8px;'>Most Active Projects</h3><ol style='margin: 0 0 16px; padding-left: 20px; color: #4b5563;'>" + "".join(top_active_rows) + "</ol>" if top_active_rows else ""}

        {"<h3 style='color: #16a34a; margin: 0 0 8px;'>Completed This Week (" + str(len(completed_this_week)) + ")</h3><ul style='margin: 0 0 16px; padding-left: 20px; color: #4b5563;'>" + "".join(completed_items) + "</ul>" if completed_items else "<p style='color: #9ca3af; font-size: 13px;'>No tasks completed this week.</p>"}

        {"<h3 style='color: #6366f1; margin: 0 0 8px;'>Created This Week (" + str(len(created_this_week)) + ")</h3><ul style='margin: 0 0 16px; padding-left: 20px; color: #4b5563;'>" + "".join(created_items) + "</ul>" if created_items else ""}
      </div>
      <p style="text-align: center; color: #9ca3af; font-size: 12px; margin-top: 16px;">Sent by Shard</p>
    </div>
    """

    subject = f"[Shard] Weekly Digest — {(now - timedelta(days=7)).strftime('%b %d')} to {now.strftime('%b %d')}"

    # Send to all email-type integrations
    integrations = (
        db.query(Integration)
        .filter(
            Integration.type == "email",
            Integration.active == True,
        )
        .all()
    )

    for intg in integrations:
        to_addrs = [addr.strip() for addr in (intg.email_to or "").split(",") if addr.strip()]
        if to_addrs:
            # Off the event loop, same reason as the daily summary above.
            await asyncio.to_thread(email_sender.send_email, to_addrs, subject, html)
            logger.info("Sent weekly digest to %s", to_addrs)


SLA_ESCALATION_DAYS = 3  # escalate priority after this many days stuck in_progress
SLA_NOTIFICATION_DAYS = 7  # fire overdue notification after this many days stuck


async def _check_sla_aging(db: Session) -> None:
    """Escalate tasks stuck in 'in_progress' status for too long.

    - > 3 days: upgrade priority to 'high' (if not already)
    - > 7 days: fire a 'task.overdue' notification
    - Skip tasks already escalated within the last 7 days.
    """
    now = now_utc()
    escalation_cutoff = now - timedelta(days=SLA_ESCALATION_DAYS)

    # Find tasks stuck in_progress
    stuck_tasks = (
        db.query(Node)
        .filter(
            graph.task_type_filter(db),
            Node.status == "in_progress",
            Node.updated_at <= escalation_cutoff,
        )
        .all()
    )

    for task in stuck_tasks:
        days_stuck = (now - _ensure_aware(task.updated_at)).days

        # Check if already escalated within the last 7 days
        recent_escalation = (
            db.query(ActivityLog)
            .filter(
                ActivityLog.task_id == task.id,
                ActivityLog.action == "task.sla_escalated",
                ActivityLog.created_at >= now - timedelta(days=7),
            )
            .first()
        )
        if recent_escalation:
            continue

        old_priority = task.priority

        # Escalate priority to high if not already
        if task.priority != "high":
            task.priority = "high"
            db.flush()

            log_activity(
                db,
                action="task.sla_escalated",
                project_id=graph.project_id_of_task(db, task.id),
                task_id=task.id,
                actor="scheduler",
                detail=f"Priority escalated from '{old_priority}' to 'high' (stuck {days_stuck} days)",
                meta={"days_stuck": days_stuck, "old_priority": old_priority},
            )
            db.commit()
            logger.info(
                "SLA escalated task '%s' from %s to high (%d days stuck)",
                task.title,
                old_priority,
                days_stuck,
            )
        elif days_stuck >= SLA_NOTIFICATION_DAYS:
            # Already high priority but stuck too long — fire notification
            log_activity(
                db,
                action="task.sla_escalated",
                project_id=graph.project_id_of_task(db, task.id),
                task_id=task.id,
                actor="scheduler",
                detail=f"Task stuck for {days_stuck} days, notification fired",
                meta={"days_stuck": days_stuck, "old_priority": old_priority},
            )
            db.commit()

            try:
                await fire_notifications(db, graph.task_view(task, db), "task.overdue", source="scheduler")
                logger.info("SLA overdue notification fired for task '%s' (%d days stuck)", task.title, days_stuck)
            except Exception as exc:
                logger.warning("Failed to fire SLA notification for task %s: %s", task.id, exc)


_last_tick_at: datetime | None = None


async def _run_tick(db: Session) -> None:
    """Run all scheduler checks, isolating failures so one broken check cannot starve the rest."""
    global _last_tick_at
    for check in (
        _check_and_fire,
        _check_recurring,
        _retry_failed_webhooks,
        _send_daily_summary,
        _send_weekly_digest,
        _check_sla_aging,
        _run_daily_backup,
    ):
        try:
            await check(db)
        except Exception as exc:
            # Roll back so the next check gets a usable session
            # (PostgreSQL aborts the transaction after any failed statement).
            db.rollback()
            logger.error("Scheduler check %s failed: %s", check.__name__, exc)
    _last_tick_at = now_utc()


def get_scheduler_health() -> dict:
    """Liveness signal for /health: the scheduler is alive if it ticked recently."""
    if _last_tick_at is None:
        return {"alive": False, "last_tick_at": None}
    age = (now_utc() - _last_tick_at).total_seconds()
    return {"alive": age < CHECK_INTERVAL_SECONDS * 2, "last_tick_at": _last_tick_at.isoformat()}


async def _resend_cut_webhooks(started: datetime) -> None:
    """What the last process was sending when it stopped, sent again as this one starts."""
    try:
        with SessionLocal() as db:
            await resend_cut(db, before=started)
    except Exception as exc:
        logger.error("Could not send again what a restart cut off: %s", exc)


async def due_date_reminder_loop() -> None:
    """Long-running asyncio task. Ticks every hour for reminders, recurring tasks, webhook retries, and daily summary."""
    global _last_tick_at
    _last_tick_at = now_utc()  # startup counts as the first heartbeat
    logger.info("Scheduler started (interval=%ds)", CHECK_INTERVAL_SECONDS)
    await _resend_cut_webhooks(_last_tick_at)
    while True:
        await asyncio.sleep(CHECK_INTERVAL_SECONDS)
        db: Session = SessionLocal()
        try:
            await _run_tick(db)
        finally:
            db.close()
