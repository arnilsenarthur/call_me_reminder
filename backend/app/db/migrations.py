"""
SQLite-first, idempotent schema migrations.

The project doesn't use Alembic; instead, it applies targeted "ensure_*" updates
on startup to keep a local SQLite database compatible with newer code.

Each function must be safe to run multiple times.
"""

from sqlalchemy import Connection, text

def _has_column(conn: Connection, *, table: str, column: str) -> bool:
    """Return True if `table` has `column` (SQLite PRAGMA table_info)."""
    rows = conn.execute(text(f"PRAGMA table_info({table})")).mappings().all()
    return any(r.get("name") == column for r in rows)

def ensure_reminders_user_id(conn: Connection, *, default_user_id: str) -> None:
    """
    Ensure reminders have a `user_id` column and backfill existing rows.

    `default_user_id` is used to attach pre-existing reminders to the seeded admin
    user created at startup.
    """
    if _has_column(conn, table="reminders", column="user_id"):
        conn.execute(
            text("UPDATE reminders SET user_id = :uid WHERE user_id IS NULL"),
            {"uid": default_user_id},
        )
        return

    conn.execute(text("ALTER TABLE reminders ADD COLUMN user_id VARCHAR(36)"))
    conn.execute(text("UPDATE reminders SET user_id = :uid WHERE user_id IS NULL"), {"uid": default_user_id})

def ensure_reminders_recurrence_interval_seconds(conn: Connection) -> None:
    """Ensure `recurrence_interval_seconds` column exists for recurring reminders."""
    if _has_column(conn, table="reminders", column="recurrence_interval_seconds"):
        return
    conn.execute(text("ALTER TABLE reminders ADD COLUMN recurrence_interval_seconds INTEGER"))

def ensure_reminders_deleted_at_utc(conn: Connection) -> None:
    """Ensure soft-delete timestamp column exists."""
    if _has_column(conn, table="reminders", column="deleted_at_utc"):
        return
    conn.execute(text("ALTER TABLE reminders ADD COLUMN deleted_at_utc DATETIME"))

def ensure_reminders_status_allows_stopped(conn: Connection) -> None:
    """
    Ensure the SQLite CHECK constraint for reminders.status includes "stopped".

    SQLite can't alter CHECK constraints directly, so this migration rebuilds the
    table and copies data across when needed.
    """
    if conn.dialect.name != "sqlite":
        return

    row = conn.execute(
        text("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'reminders'"),
    ).mappings().first()
    if not row:
        return
    create_sql = row.get("sql")
    if not isinstance(create_sql, str):
        return
    if "stopped" in create_sql:
        return
    if "CHECK" not in create_sql:
        return

    columns = [r.get("name") for r in conn.execute(text("PRAGMA table_info(reminders)")).mappings().all()]
    columns = [c for c in columns if isinstance(c, str)]
    if not columns:
        return

    conn.execute(text("ALTER TABLE reminders RENAME TO reminders_old"))
    conn.execute(
        text(
            """
            CREATE TABLE reminders (
                id VARCHAR(36) NOT NULL,
                user_id VARCHAR(36),
                title VARCHAR(120) NOT NULL,
                message TEXT NOT NULL,
                phone_number VARCHAR(32) NOT NULL,
                scheduled_for_utc DATETIME NOT NULL,
                timezone VARCHAR(64) NOT NULL,
                status VARCHAR(20) NOT NULL DEFAULT 'scheduled',
                attempts INTEGER NOT NULL DEFAULT 0,
                next_attempt_at_utc DATETIME,
                last_error TEXT,
                recurrence_interval_seconds INTEGER,
                call_started_at_utc DATETIME,
                call_completed_at_utc DATETIME,
                deleted_at_utc DATETIME,
                created_at_utc DATETIME DEFAULT (CURRENT_TIMESTAMP),
                updated_at_utc DATETIME DEFAULT (CURRENT_TIMESTAMP),
                PRIMARY KEY (id),
                CONSTRAINT reminder_status CHECK (status IN ('scheduled', 'calling', 'completed', 'stopped', 'failed'))
            )
            """
        )
    )

    desired_cols = [
        "id",
        "user_id",
        "title",
        "message",
        "phone_number",
        "scheduled_for_utc",
        "timezone",
        "status",
        "attempts",
        "next_attempt_at_utc",
        "last_error",
        "recurrence_interval_seconds",
        "call_started_at_utc",
        "call_completed_at_utc",
        "deleted_at_utc",
        "created_at_utc",
        "updated_at_utc",
    ]
    copy_cols = [c for c in desired_cols if c in columns]
    col_sql = ", ".join(copy_cols)
    conn.execute(text(f"INSERT INTO reminders ({col_sql}) SELECT {col_sql} FROM reminders_old"))
    conn.execute(text("DROP TABLE reminders_old"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_reminders_user_id ON reminders (user_id)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_reminders_status ON reminders (status)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_reminders_scheduled_for_utc ON reminders (scheduled_for_utc)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_reminders_next_attempt_at_utc ON reminders (next_attempt_at_utc)"))
    conn.execute(text("CREATE INDEX IF NOT EXISTS ix_reminders_deleted_at_utc ON reminders (deleted_at_utc)"))

def ensure_users_name(conn: Connection) -> None:
    """Ensure users have an optional display name."""
    if _has_column(conn, table="users", column="name"):
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN name VARCHAR(120)"))

def ensure_users_phone_number(conn: Connection) -> None:
    """Ensure users have an optional phone number field."""
    if _has_column(conn, table="users", column="phone_number"):
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN phone_number VARCHAR(32)"))

def ensure_users_utc_setting(conn: Connection) -> None:
    """Ensure users have a `utc_setting` field and backfill default value."""
    if _has_column(conn, table="users", column="utc_setting"):
        conn.execute(text("UPDATE users SET utc_setting = 'auto' WHERE utc_setting IS NULL OR TRIM(utc_setting) = ''"))
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN utc_setting VARCHAR(16)"))
    conn.execute(text("UPDATE users SET utc_setting = 'auto' WHERE utc_setting IS NULL OR TRIM(utc_setting) = ''"))

def ensure_users_language(conn: Connection) -> None:
    """Ensure users have a preferred language field and backfill default value."""
    if _has_column(conn, table="users", column="language"):
        conn.execute(text("UPDATE users SET language = 'en_us' WHERE language IS NULL OR TRIM(language) = ''"))
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN language VARCHAR(16)"))
    conn.execute(text("UPDATE users SET language = 'en_us' WHERE language IS NULL OR TRIM(language) = ''"))

def ensure_users_user_type(conn: Connection) -> None:
    """Ensure users have a `user_type` column for role-based behavior (admin/user)."""
    if _has_column(conn, table="users", column="user_type"):
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN user_type VARCHAR(20)"))
