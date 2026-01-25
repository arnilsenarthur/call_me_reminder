# Backend Routes

All successful responses use this envelope:

```json
{ "success": true, "data": {} }
```

All error responses use this envelope:

```json
{ "success": false, "message": "..." }
```

Validation errors (HTTP 422) include field details:

```json
{
  "success": false,
  "message": "Invalid request",
  "fields": [{ "field": "email", "problem": "missing", "message": "email is required" }]
}
```

## Health

### GET /health

Response:

```json
{ "success": true, "data": { "status": "ok" } }
```

## Auth

### POST /api/auth/login

Request:

```json
{ "email": "admin@admin.com", "password": "admin" }
```

Response:

```json
{ "success": true, "data": { "access_token": "JWT", "token_type": "bearer" } }
```

### POST /api/auth/register

Request:

```json
{ "email": "new@user.com", "name": "New User", "password": "secret" }
```

Response:

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "new@user.com",
    "user_type": "user",
    "name": "New User"
  }
}
```

### GET /api/auth/me (Authorization required)

Response:

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "admin@admin.com",
    "user_type": "admin",
    "name": "Admin",
    "phone_number": "+14155552671"
  }
}
```

### PUT /api/auth/me (Authorization required)

Request (at least one field required):

```json
{ "name": "Admin", "phone_number": "+14155552671" }
```

Response:

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "admin@admin.com",
    "user_type": "admin",
    "name": "Admin",
    "phone_number": "+14155552671"
  }
}
```

## Reminders (Authorization required)

### POST /api/reminders

Request:

```json
{
  "title": "Call me",
  "message": "This is a test reminder",
  "phone_number": "+14155552671",
  "recurrence_interval_seconds": 3600,
  "scheduled_for_utc": "2099-01-01T00:00:00Z"
}
```

Response:

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "title": "Call me",
    "message": "This is a test reminder",
    "phone_number": "+14155552671",
    "recurrence_interval_seconds": 3600,
    "scheduled_for_utc": "2099-01-01T00:00:00Z",
    "status": "scheduled",
    "attempts": 0,
    "created_at_utc": "2099-01-01T00:00:00Z",
    "updated_at_utc": "2099-01-01T00:00:00Z"
  }
}
```

### GET /api/reminders

Query params:
- `group`: `active|finished`
- `include_deleted`: `true|false` (default `false`)
- `status`: `scheduled|calling|completed|stopped|failed`
- `search`: string (matches title/message)
- `sort`: `soonest|latest` (ignored when `group=finished`, which is always newest-first)
- `limit`: 1..200
- `offset`: 0+

Response:

```json
{ "success": true, "data": [/* ReminderOut[] */] }
```

### GET /api/reminders/{reminder_id}

Response:

```json
{ "success": true, "data": {/* ReminderOut */} }
```

### PUT /api/reminders/{reminder_id}

Request (all fields optional):

```json
{
  "title": "Updated title",
  "message": "Updated message",
  "phone_number": "+14155552671",
  "recurrence_interval_seconds": 3600,
  "scheduled_for_utc": "2099-01-01T01:00:00Z"
}
```

Response:

```json
{ "success": true, "data": {/* ReminderOut */} }
```

### POST /api/reminders/{reminder_id}/stop

Stops a reminder (cancels recurrence and marks status as `stopped`).

Response:

```json
{ "success": true, "data": {/* ReminderOut */} }
```

### GET /api/reminders/{reminder_id}/activity

Response:

```json
{ "success": true, "data": [/* ReminderActivityOut[] */] }
```

### DELETE /api/reminders/{reminder_id}

Response:

```json
{ "success": true }
```

### POST /api/reminders/process-due

Manually processes due reminders once.

Response:

```json
{ "success": true, "data": { "processed": 0 } }
```

## Scheduler

Notes:
- `GET /api/scheduler` requires any authenticated user.
- `PUT /api/scheduler`, `POST /api/scheduler/pause`, `POST /api/scheduler/resume` require an admin user.

### GET /api/scheduler

Response:

```json
{ "success": true, "data": { "enabled": true, "running": true, "next_run_time": "2026-01-22T00:25:30+00:00" } }
```

### PUT /api/scheduler (Admin only)

Request:

```json
{ "poll_seconds": 30 }
```

Response:

```json
{ "success": true, "data": { "enabled": true, "running": true, "next_run_time": "..." } }
```

### POST /api/scheduler/pause (Admin only)

Response:

```json
{ "success": true, "data": { "enabled": true, "running": true, "next_run_time": "..." } }
```

### POST /api/scheduler/resume (Admin only)

Response:

```json
{ "success": true, "data": { "enabled": true, "running": true, "next_run_time": "..." } }
```

### GET /api/scheduler/vapi/test (Admin only)

Checks that Vapi credentials are valid for the configured assistant and phone number.

Response:

```json
{
  "success": true,
  "data": {
    "assistant_ok": true,
    "assistant_status": 200,
    "phone_number_ok": true,
    "phone_number_status": 200
  }
}
```

### POST /api/scheduler/vapi/test-call (Admin only)

Creates a real Vapi call using the configured assistant and phone number.

Request:

```json
{ "phone_number": "+14155552671", "title": "Test call", "message": "This is only a test." }
```

Success response:

```json
{ "success": true, "data": { "vapi_response": {} } }
```

HTTP error response:

```json
{
  "success": false,
  "message": "vapi_call_failed_httpstatuserror",
  "data": { "status_code": 400, "detail": "..." }
}
```
