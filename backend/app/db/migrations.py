from sqlalchemy import Connection, text

def _has_column(conn: Connection, *, table: str, column: str) -> bool:
    rows = conn.execute(text(f"PRAGMA table_info({table})")).mappings().all()
    return any(r.get("name") == column for r in rows)

def ensure_reminders_user_id(conn: Connection, *, default_user_id: str) -> None:
    if _has_column(conn, table="reminders", column="user_id"):
        conn.execute(
            text("UPDATE reminders SET user_id = :uid WHERE user_id IS NULL"),
            {"uid": default_user_id},
        )
        return

    conn.execute(text("ALTER TABLE reminders ADD COLUMN user_id VARCHAR(36)"))
    conn.execute(text("UPDATE reminders SET user_id = :uid WHERE user_id IS NULL"), {"uid": default_user_id})

def ensure_reminders_recurrence_interval_seconds(conn: Connection) -> None:
    if _has_column(conn, table="reminders", column="recurrence_interval_seconds"):
        return
    conn.execute(text("ALTER TABLE reminders ADD COLUMN recurrence_interval_seconds INTEGER"))

def ensure_users_name(conn: Connection) -> None:
    if _has_column(conn, table="users", column="name"):
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN name VARCHAR(120)"))

def ensure_users_phone_number(conn: Connection) -> None:
    if _has_column(conn, table="users", column="phone_number"):
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN phone_number VARCHAR(32)"))

def ensure_users_user_type(conn: Connection) -> None:
    if _has_column(conn, table="users", column="user_type"):
        return
    conn.execute(text("ALTER TABLE users ADD COLUMN user_type VARCHAR(20)"))
