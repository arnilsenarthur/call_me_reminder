"""
APScheduler integration for processing reminders.

The scheduler runs in-process (BackgroundScheduler) and periodically triggers a
tick that processes due reminders (including retries).
"""

import asyncio
import logging
import math
from datetime import datetime
from functools import partial

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger

from app.core.config import settings
from app.db.session import SessionLocal
from app.services.reminder_processor import process_due_reminders

logger = logging.getLogger(__name__)

def _tick() -> None:
    """
    Single scheduler tick.

    APScheduler jobs are synchronous by default, so we run the async reminder
    processor with asyncio.run().
    """
    db = SessionLocal()
    try:
        logger.info("scheduler.tick started")
        processed = asyncio.run(process_due_reminders(db))
        logger.info("scheduler.tick finished processed=%s", processed)
    except Exception:
        logger.exception("scheduler.tick failed")
    finally:
        db.close()

def _next_aligned_run(now: datetime, *, seconds: int) -> datetime:
    """Align the first run to the next interval boundary for nicer scheduling."""
    aligned_ts = math.ceil(now.timestamp() / seconds) * seconds
    return datetime.fromtimestamp(aligned_ts, tz=now.tzinfo)

def build_scheduler() -> BackgroundScheduler:
    """Create and configure the background scheduler instance."""
    scheduler = BackgroundScheduler()
    logger.info("scheduler.build poll_seconds=%s timezone=%s", settings.scheduler_poll_seconds, scheduler.timezone)
    add_process_due_job(scheduler, seconds=settings.scheduler_poll_seconds)
    return scheduler

def add_process_due_job(scheduler: BackgroundScheduler, *, seconds: int) -> None:
    """Add or replace the recurring job that processes due reminders."""
    start_at = _next_aligned_run(datetime.now(scheduler.timezone), seconds=seconds)
    logger.info("scheduler.job.add id=process_due_reminders seconds=%s start_at=%s", seconds, start_at.isoformat())
    scheduler.add_job(
        func=partial(_tick),
        trigger=IntervalTrigger(seconds=seconds, start_date=start_at),
        max_instances=1,
        coalesce=True,
        replace_existing=True,
        id="process_due_reminders",
    )

def update_process_due_interval(scheduler: BackgroundScheduler, *, seconds: int) -> None:
    """Update the interval (poll rate) of the reminder processing job."""
    start_at = _next_aligned_run(datetime.now(scheduler.timezone), seconds=seconds)
    logger.info("scheduler.job.update id=process_due_reminders seconds=%s start_at=%s", seconds, start_at.isoformat())
    scheduler.reschedule_job(
        "process_due_reminders",
        trigger=IntervalTrigger(seconds=seconds, start_date=start_at),
    )
    scheduler.modify_job("process_due_reminders", next_run_time=start_at)
