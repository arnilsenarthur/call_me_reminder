"use client";

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import { createApiClient } from "@/lib/api";
import { initUiTooltips, lockBodyScroll, scheduleInitUiPickers } from "@/lib/library";
import type { ReminderActivityOut, ReminderOut, SchedulerStatus } from "@/lib/types";
import { formatIso, normalizeIsoForDateParsing, toQueryString, toUtcIsoFromDatetimeLocal } from "@/lib/utils";
import { useI18n, type TranslationKey } from "@/languages/i18n";

import { DangerButton, ErrorBanner, SecondaryButton, WarningButton, cx, Spinner, useCloseAfterDelay, ModalShell, type ModalState } from "./core";
import { PhoneField, PickerInput, TextField, type PickerKind } from "./forms";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheckCircle,
  IconEdit,
  IconPause,
  IconPlay,
  IconPlus,
  IconSearch,
  IconTrash,
  IconX,
} from "./icons";

type ThemeMode = "light" | "dark";

const THEME_KEY = "cmr_theme";
const THEME_EVENT = "cmr_theme";

function getPreferredTheme(): ThemeMode {
  if (typeof window === "undefined") return "light";
  const stored = window.localStorage.getItem(THEME_KEY);
  if (stored === "light" || stored === "dark") return stored;
  const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  return prefersDark ? "dark" : "light";
}

function applyTheme(theme: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function setThemePreference(theme: ThemeMode) {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(THEME_KEY, theme);
  window.dispatchEvent(new Event(THEME_EVENT));
  applyTheme(theme);
}

function subscribeTheme(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener(THEME_EVENT, handler);

  const mm = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  if (mm) mm.addEventListener("change", handler);

  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener(THEME_EVENT, handler);
    if (mm) mm.removeEventListener("change", handler);
  };
}

export function ThemeCornerToggle({ className }: { className?: string }) {
  const { t } = useI18n();
  const theme = useSyncExternalStore<ThemeMode>(subscribeTheme, getPreferredTheme, () => "light");
  const [animating, setAnimating] = useState(false);

  useEffect(() => {
    initUiTooltips();
  }, []);

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    if (!animating) return;
    const t = window.setTimeout(() => setAnimating(false), 280);
    return () => window.clearTimeout(t);
  }, [animating]);

  const toggle = useCallback(() => {
    const next: ThemeMode = theme === "dark" ? "light" : "dark";
    setAnimating(false);
    window.requestAnimationFrame(() => setAnimating(true));
    setThemePreference(next);
  }, [theme]);

  return (
    <div className={cx("ui-theme-corner", className)}>
      <button type="button" className="ui-theme-toggle" onClick={toggle} aria-label={t("theme_toggle_aria")}>
        <span className={cx("ui-theme-icon", animating ? "ui-theme-icon-animate" : "")} aria-hidden="true">
          {theme === "dark" ? <ThemeIconMoon /> : <ThemeIconSun />}
        </span>
      </button>
    </div>
  );
}

function ThemeIconMoon() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <g transform="translate(-0.75 0)">
        <path
          d="M21 14.5a8.5 8.5 0 0 1-10.5-10A7 7 0 1 0 21 14.5Z"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </g>
    </svg>
  );
}

function ThemeIconSun() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path
        d="M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function SegmentedTabButton({
  active,
  disabled,
  onClick,
  side,
  tooltip,
  tooltipColor,
  children,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  side: "left" | "right";
  tooltip?: string;
  tooltipColor?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      data-tooltip={tooltip}
      data-tooltip-color={tooltip ? tooltipColor : undefined}
      className={cx(
        "ui-button ui-button-sm w-full justify-center",
        active ? "ui-button-primary" : "ui-button-secondary",
        side === "left"
          ? "!rounded-l-[var(--radius-md)] !rounded-r-none"
          : "!rounded-r-[var(--radius-md)] !rounded-l-none -ml-[2px]",
        disabled ? "opacity-50" : "",
      )}
    >
      {children}
    </button>
  );
}

function PickerField({
  kind,
  label,
  value,
  onValueChange,
  step,
  min,
  onBlur,
  issue,
  showValidation,
  message,
  tone,
  clearable = true,
  ariaInvalid,
  disabled,
}: {
  kind: PickerKind;
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  step?: string | number;
  min?: string;
  onBlur?: () => void;
  issue?: string | null;
  showValidation?: boolean;
  message?: string;
  tone?: "error" | "success" | "hint";
  clearable?: boolean;
  ariaInvalid?: boolean;
  disabled?: boolean;
}) {
  const show = Boolean(showValidation);
  const validationClassName = show && issue ? "ui-invalid" : "";
  const derivedMessage = message ?? (show ? issue ?? undefined : undefined);
  const derivedTone: "error" | "success" | "hint" = tone ?? (issue ? "error" : "hint");
  const derivedAriaInvalid = ariaInvalid ?? (show && Boolean(issue));

  return (
    <label className="block">
      <div className="ui-field-label">{label}</div>
      <PickerInput
        kind={kind}
        value={value}
        onValueChange={onValueChange}
        step={step}
        min={min}
        onBlur={onBlur}
        clearable={clearable}
        ariaInvalid={derivedAriaInvalid}
        validationClassName={validationClassName}
        disabled={disabled}
      />
      {derivedMessage ? (
        <div
          className={cx(
            "ui-field-message",
            derivedTone === "error" ? "ui-field-message-error" : "",
            derivedTone === "success" ? "ui-field-message-success" : "",
          )}
        >
          {derivedMessage}
        </div>
      ) : null}
    </label>
  );
}

function RecurrenceField({
  enabled,
  onEnabledChange,
  timeValue,
  onTimeValueChange,
  onTouch,
  issue,
  showValidation,
  disabled,
  message,
  tone,
}: {
  enabled: boolean;
  onEnabledChange: (enabled: boolean) => void;
  timeValue: string;
  onTimeValueChange: (value: string) => void;
  onTouch: () => void;
  issue?: string | null;
  showValidation?: boolean;
  disabled?: boolean;
  message?: string;
  tone?: "error" | "success" | "hint";
}) {
  const { t } = useI18n();
  const labelId = useId();

  useEffect(() => {
    if (!enabled) return;
    return scheduleInitUiPickers();
  }, [enabled]);

  return (
    <div className="ui-stack ui-gap-2">
      <div className="ui-row ui-gap-2 items-center">
        <button
          type="button"
          className={cx("ui-toggle", enabled ? "ui-toggle-on" : "", disabled ? "cursor-not-allowed opacity-60" : "")}
          role="switch"
          aria-checked={enabled}
          aria-labelledby={labelId}
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            onEnabledChange(!enabled);
            onTouch();
          }}
          onBlur={onTouch}
        >
          <span className="ui-toggle-thumb" aria-hidden="true" />
        </button>
        <span id={labelId} className="text-sm">
          {t("recurrence_toggle_label")}
        </span>
      </div>
      {enabled ? (
        <PickerField
          kind="time"
          label={t("field_interval")}
          value={timeValue}
          onValueChange={onTimeValueChange}
          onBlur={onTouch}
          issue={issue}
          showValidation={showValidation}
          clearable={false}
          step="60"
          disabled={disabled}
        />
      ) : null}
      {message ? (
        <div
          className={cx(
            "ui-field-message",
            tone === "error" ? "ui-field-message-error" : "",
            tone === "success" ? "ui-field-message-success" : "",
          )}
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}

type TranslateFn = ReturnType<typeof useI18n>["t"];

// Map backend activity event types (stored as strings) to i18n keys.
// This keeps the server payload stable while letting the UI display localized labels.
function getActivityEventKey(eventType: string | null | undefined): TranslationKey {
  switch (eventType) {
    case "created":
      return "reminder_activity_event_created";
    case "updated":
      return "reminder_activity_event_updated";
    case "deleted":
      return "reminder_activity_event_deleted";
    case "stopped":
      return "reminder_activity_event_stopped";
    case "calling":
      return "reminder_activity_event_calling";
    case "completed":
      return "reminder_activity_event_completed";
    case "failed":
      return "reminder_activity_event_failed";
    case "retry_scheduled":
      return "reminder_activity_event_retry_scheduled";
    case "recurring_rescheduled":
      return "reminder_activity_event_recurring_rescheduled";
    default:
      return "reminder_activity_event_unknown";
  }
}

// Convert reminder status values (stored as strings) into localized UI text.
// Unknown statuses fall back to the raw value so logs remain readable even if
// the backend introduces a new status.
function getActivityStatusText(status: string | null | undefined, t: TranslateFn): string | null {
  if (!status) return null;
  switch (status) {
    case "scheduled":
      return t("reminder_status_scheduled");
    case "calling":
      return t("reminder_status_calling");
    case "completed":
      return t("reminder_status_success");
    case "stopped":
      return t("reminder_status_stopped");
    case "failed":
      return t("reminder_status_failed");
    case "deleted":
      return t("reminder_status_deleted");
    default:
      return status;
  }
}

// Localize/format activity message payloads when they represent a timestamp.
// Backend uses ISO strings for:
// - retry_scheduled: message = next_attempt_at_utc.isoformat()
// - recurring_rescheduled: message = scheduled_for_utc.isoformat()
// For all other messages (including backend error strings), we show the raw text.
function getActivityMessageText(
  ev: ReminderActivityOut,
  t: TranslateFn,
  formatIsoForUtcSetting: (iso: string | null | undefined) => string,
): string | null {
  if (!ev.message) return null;
  const raw = String(ev.message);
  const isIsoLike = Number.isFinite(new Date(normalizeIsoForDateParsing(raw)).getTime());
  if (ev.event_type === "retry_scheduled" && isIsoLike) {
    return t("reminder_activity_retry_scheduled_for", { time: formatIsoForUtcSetting(raw) });
  }
  if (ev.event_type === "recurring_rescheduled" && isIsoLike) {
    return t("reminder_activity_recurring_rescheduled_for", { time: formatIsoForUtcSetting(raw) });
  }
  return raw;
}

function getRequiredIssue(value: string, label: string, t: TranslateFn): string | null {
  if (!value.trim()) return t("validation_required", { label });
  return null;
}

function getPhoneIssue(value: string, required: boolean, t: TranslateFn): string | null {
  const v = value.trim();
  if (!v) return required ? t("validation_phone_required") : null;
  if (!/^\+\d{10,15}$/.test(v)) return t("validation_phone_e164");
  return null;
}

function formatSecondsToTimeValue(seconds: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 * 60 - 1, Math.floor(seconds)));
  const totalMinutes = Math.floor(clamped / 60);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const pad2 = (n: number) => String(n).padStart(2, "0");
  return `${pad2(hours)}:${pad2(minutes)}`;
}

function parseTimeValueToSeconds(value: string): number | null {
  const v = value.trim();
  if (!v) return null;
  const parts = v.split(":");
  if (parts.length !== 2) return null;
  const [rawHours, rawMinutes] = parts;
  if (!/^\d+$/.test(rawHours) || !/^\d+$/.test(rawMinutes)) return null;
  const hours = Number(rawHours);
  const minutes = Number(rawMinutes);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (minutes < 0 || minutes >= 60) return null;
  if (hours < 0) return null;
  const total = hours * 3600 + minutes * 60;
  if (!Number.isFinite(total)) return null;
  return total;
}

function getRecurrenceIssue(enabled: boolean, timeValue: string, t: TranslateFn): string | null {
  if (!enabled) return null;
  if (!timeValue.trim()) return t("validation_recurrence_required");
  const seconds = parseTimeValueToSeconds(timeValue);
  if (seconds === null) return t("validation_recurrence_invalid");
  if (seconds < 0) return t("validation_recurrence_min");
  if (seconds >= 24 * 60 * 60) return t("validation_recurrence_max");
  return null;
}

function toLocalDateTimeParts(iso: string, utcSetting: "auto" | "utc"): { date: string; time: string } {
  const d = new Date(normalizeIsoForDateParsing(iso));
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const date =
    utcSetting === "utc"
      ? `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
      : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = utcSetting === "utc" ? `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return { date, time };
}

function toLocalDateTimePartsFromDate(d: Date, utcSetting: "auto" | "utc"): { date: string; time: string } {
  if (Number.isNaN(d.getTime())) return { date: "", time: "" };
  const pad2 = (n: number) => String(n).padStart(2, "0");
  const date =
    utcSetting === "utc"
      ? `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`
      : `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const time = utcSetting === "utc" ? `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` : `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
  return { date, time };
}

function compareRemindersNewestFirst(a: ReminderOut, b: ReminderOut): number {
  const ta = new Date(normalizeIsoForDateParsing(a.scheduled_for_utc)).getTime();
  const tb = new Date(normalizeIsoForDateParsing(b.scheduled_for_utc)).getTime();
  if (Number.isFinite(ta) && Number.isFinite(tb) && ta !== tb) return tb - ta;
  const ca = new Date(normalizeIsoForDateParsing(a.created_at_utc)).getTime();
  const cb = new Date(normalizeIsoForDateParsing(b.created_at_utc)).getTime();
  if (Number.isFinite(ca) && Number.isFinite(cb) && ca !== cb) return cb - ca;
  return String(b.id ?? "").localeCompare(String(a.id ?? ""));
}

function formatCountdownSeconds(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const weeks = Math.floor(clamped / (7 * 24 * 60 * 60));
  const days = Math.floor((clamped % (7 * 24 * 60 * 60)) / (24 * 60 * 60));
  const hours = Math.floor((clamped % (24 * 60 * 60)) / (60 * 60));
  const minutes = Math.floor((clamped % (60 * 60)) / 60);
  const seconds = clamped % 60;

  const parts: string[] = [];
  if (weeks) parts.push(`${weeks}w`);
  if (days) parts.push(`${days}d`);
  if (hours) parts.push(`${hours}h`);
  if (minutes) parts.push(`${minutes}m`);
  parts.push(`${seconds}s`);
  return parts.join("");
}

function ReminderCard({
  reminder,
  onActivity,
  onEdit,
  onStop,
  onDelete,
  statusBadge,
  showStatusIcon,
  showProgress,
  retryProgressBaseMs,
  disabled,
  formatIsoForDisplay,
  className,
}: {
  reminder: ReminderOut;
  onActivity?: () => void;
  onEdit?: () => void;
  onStop?: () => void;
  onDelete?: () => void;
  statusBadge?: { text: string; tone: "success" | "warning" | "danger" } | null;
  showStatusIcon?: boolean;
  showProgress?: boolean;
  retryProgressBaseMs?: number;
  disabled?: boolean;
  formatIsoForDisplay?: (iso: string | null | undefined) => string;
  className?: string;
}) {
  const { t } = useI18n();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!showProgress) return;
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [showProgress]);

  const recurrenceText =
    typeof reminder.recurrence_interval_seconds === "number"
      ? t("reminder_repeats_every", { interval: formatSecondsToTimeValue(reminder.recurrence_interval_seconds) })
      : null;
  const hasActions = Boolean(onEdit || onStop || onDelete);
  const countdownText = useMemo(() => {
    if (!showProgress) return null;
    if (reminder.status === "calling") return t("reminder_calling");

    const nextIso = reminder.next_attempt_at_utc ?? reminder.scheduled_for_utc;
    const nextTs = new Date(normalizeIsoForDateParsing(nextIso)).getTime();
    if (!Number.isFinite(nextTs)) return null;
    const secondsLeft = Math.max(0, Math.floor((nextTs - now + 999) / 1000));
    return formatCountdownSeconds(secondsLeft);
  }, [now, reminder.next_attempt_at_utc, reminder.scheduled_for_utc, reminder.status, showProgress, t]);
  const showCountdown = Boolean(countdownText) && Boolean(showProgress) && Math.floor(now / 3000) % 2 === 1;
  const phoneOrCountdownText = showCountdown ? countdownText : reminder.phone_number;
  const badgeStyle =
    statusBadge?.tone === "success"
      ? {
          borderColor: "color-mix(in srgb, var(--success) 55%, var(--border))",
          background: "color-mix(in srgb, var(--success) 9%, var(--card))",
          color: "color-mix(in srgb, var(--success) 85%, var(--foreground))",
        }
      : statusBadge?.tone === "warning"
        ? {
            borderColor: "color-mix(in srgb, var(--warning) 60%, var(--border))",
            background: "color-mix(in srgb, var(--warning) 10%, var(--card))",
            color: "color-mix(in srgb, var(--warning) 85%, var(--foreground))",
          }
        : statusBadge?.tone === "danger"
          ? {
              borderColor: "color-mix(in srgb, var(--danger) 60%, var(--border))",
              background: "color-mix(in srgb, var(--danger) 9%, var(--card))",
              color: "color-mix(in srgb, var(--danger) 85%, var(--foreground))",
            }
          : undefined;
  const cardTintStyle =
    statusBadge?.tone === "success"
      ? {
          borderColor: "color-mix(in srgb, var(--success) 45%, var(--border))",
          background: "color-mix(in srgb, var(--success) 10%, var(--card))",
        }
      : statusBadge?.tone === "warning"
        ? {
            borderColor: "color-mix(in srgb, var(--warning) 45%, var(--border))",
            background: "color-mix(in srgb, var(--warning) 12%, var(--card))",
          }
        : statusBadge?.tone === "danger"
          ? {
              borderColor: "color-mix(in srgb, var(--danger) 45%, var(--border))",
              background: "color-mix(in srgb, var(--danger) 10%, var(--card))",
            }
          : undefined;

  const progress = useMemo(() => {
    if (!showProgress) return null;
    const nextIso = reminder.next_attempt_at_utc ?? reminder.scheduled_for_utc;
    const nextTs = new Date(normalizeIsoForDateParsing(nextIso)).getTime();
    if (!Number.isFinite(nextTs)) return null;

    const createdTs = new Date(normalizeIsoForDateParsing(reminder.created_at_utc)).getTime();
    const updatedTs = new Date(normalizeIsoForDateParsing(reminder.updated_at_utc)).getTime();

    let baseTs: number;
    if (reminder.next_attempt_at_utc) {
      baseTs = typeof retryProgressBaseMs === "number" ? retryProgressBaseMs : Number.isFinite(updatedTs) ? updatedTs : createdTs;
    } else if (typeof reminder.recurrence_interval_seconds === "number") {
      const intervalMs = reminder.recurrence_interval_seconds * 1000;
      baseTs = Math.max(createdTs, nextTs - intervalMs);
    } else {
      baseTs = createdTs;
    }

    if (!Number.isFinite(baseTs)) return null;
    if (baseTs >= nextTs) baseTs = nextTs - 1;
    const denom = nextTs - baseTs;
    if (denom <= 0) return null;
    const raw = (now - baseTs) / denom;
    return Math.max(0, Math.min(1, raw));
  }, [
    now,
    reminder.created_at_utc,
    reminder.next_attempt_at_utc,
    reminder.recurrence_interval_seconds,
    reminder.scheduled_for_utc,
    reminder.updated_at_utc,
    retryProgressBaseMs,
    showProgress,
  ]);

  const shouldShowStatusIcon = showStatusIcon ?? Boolean(showProgress);
  const statusIndicator = !shouldShowStatusIcon
    ? null
    : reminder.status === "calling"
      ? {
          node: <Spinner size={12} className="text-white" />,
          tooltip: t("reminder_status_calling"),
          tooltipColor: "blue" as const,
          background: "var(--accent)",
        }
      : reminder.status === "failed"
        ? {
            node: reminder.next_attempt_at_utc ? <IconAlertTriangle size={16} className="text-white" /> : <IconAlertCircle size={16} className="text-white" />,
            tooltip: reminder.next_attempt_at_utc ? t("reminder_status_failed_retry") : t("reminder_status_failed"),
            tooltipColor: reminder.next_attempt_at_utc ? ("yellow" as const) : ("red" as const),
            background: reminder.next_attempt_at_utc ? "var(--warning)" : "var(--danger)",
          }
        : reminder.status === "completed"
          ? {
              node: <IconCheckCircle size={14} className="text-white" />,
              tooltip: t("reminder_status_success"),
              tooltipColor: "green" as const,
              background: "var(--success)",
            }
          : null;

  return (
    <div className={cx("ui-card !p-6", "ui-reminder-card", className ?? "")} style={cardTintStyle}>
      {statusIndicator ? (
        <div
          className="ui-reminder-status-badge"
          style={{ background: statusIndicator.background }}
          data-tooltip={statusIndicator.tooltip}
          data-tooltip-color={statusIndicator.tooltipColor}
          data-tooltip-position="top"
          aria-label={statusIndicator.tooltip}
        >
          {statusIndicator.node}
        </div>
      ) : null}
      {hasActions ? (
        <div className="ui-card-corner-action ui-stack ui-gap-1 items-end" data-no-swipe>
          {onEdit ? (
            <button
              type="button"
              className="ui-icon-plain ui-icon-plain-blue h-8 w-8"
              onClick={(e) => {
                e.stopPropagation();
                onEdit();
              }}
              disabled={disabled}
              aria-label={t("reminder_action_edit_aria")}
              data-tooltip={t("reminder_action_edit_tooltip")}
              data-tooltip-color="blue"
              data-tooltip-position="left"
            >
              <IconEdit />
            </button>
          ) : null}
          {onStop ? (
            <button
              type="button"
              className="ui-icon-plain ui-icon-plain-warning h-8 w-8"
              onClick={(e) => {
                e.stopPropagation();
                onStop();
              }}
              disabled={disabled}
              aria-label={t("reminder_action_cancel_aria")}
              data-tooltip={t("reminder_action_cancel_tooltip")}
              data-tooltip-color="yellow"
              data-tooltip-position="left"
            >
              <IconX />
            </button>
          ) : null}
          {onDelete ? (
            <button
              type="button"
              className="ui-icon-plain ui-icon-plain-danger h-8 w-8"
              onClick={(e) => {
                e.stopPropagation();
                onDelete();
              }}
              disabled={disabled}
              aria-label={t("reminder_action_delete_aria")}
              data-tooltip={t("reminder_action_delete_tooltip")}
              data-tooltip-color="red"
              data-tooltip-position="left"
            >
              <IconTrash />
            </button>
          ) : null}
        </div>
      ) : null}

      <div className={cx("ui-min-width-0 ui-stack ui-gap-4", hasActions ? "ui-card-corner-pad" : "")}>
        <div className="ui-min-width-0 ui-row ui-wrap items-center ui-gap-2 text-xs text-[color:var(--muted)]">
          <span>{(formatIsoForDisplay ?? formatIso)(reminder.scheduled_for_utc)}</span>
          {recurrenceText ? <span>({recurrenceText})</span> : null}
          {onActivity ? (
            <button
              type="button"
              className="ui-status-pill ui-status-pill-strong !px-2 !py-1 text-[10px] font-semibold leading-none tracking-wide cursor-pointer"
              style={{
                borderColor: "color-mix(in srgb, var(--accent) 55%, var(--border))",
                background: "color-mix(in srgb, var(--accent) 9%, var(--card))",
                color: "color-mix(in srgb, var(--accent) 85%, var(--foreground))",
              }}
              onClick={(e) => {
                e.stopPropagation();
                onActivity();
              }}
              disabled={disabled}
              aria-label={t("reminder_action_activity_aria")}
              data-tooltip={t("reminder_action_activity_tooltip")}
              data-tooltip-color="blue"
              data-tooltip-position="top"
              data-no-swipe
            >
              {t("reminder_activity_title")}
            </button>
          ) : null}
          {statusBadge ? (
            <span className="ui-status-pill ui-status-pill-strong !px-2 !py-1 text-[10px] font-semibold leading-none tracking-wide" style={badgeStyle}>
              {statusBadge.text}
            </span>
          ) : null}
        </div>

        <div className="ui-min-width-0">
          <div className="truncate text-lg font-semibold leading-snug text-[color:var(--foreground)]">{reminder.title}</div>
          <div className="line-clamp-3 text-sm leading-relaxed text-[color:var(--muted)]">{reminder.message}</div>
          <div className="ui-space-top-1 text-sm text-[color:var(--muted)]">
            <span key={showCountdown ? "countdown" : "phone"} className="ui-swap-fade">
              {phoneOrCountdownText}
            </span>
          </div>
        </div>

        {reminder.next_attempt_at_utc ? (
          <div className="text-xs text-[color:var(--muted)]">
            {t("reminder_next_attempt", { time: (formatIsoForDisplay ?? formatIso)(reminder.next_attempt_at_utc) })}
          </div>
        ) : null}
      </div>
      {progress !== null ? (
        <div className="ui-reminder-progress" aria-hidden="true">
          <div className="ui-reminder-progress-bar" style={{ transform: `scaleX(${progress})` }} />
        </div>
      ) : null}
    </div>
  );
}

export function DashboardRemindersCard({
  api,
  onError,
  token,
  utcSetting,
}: {
  api: ReturnType<typeof createApiClient>;
  onError: (err: unknown) => void;
  token: string | null;
  utcSetting: "auto" | "utc";
}) {
  const { t } = useI18n();
  const [items, setItems] = useState<ReminderOut[]>([]);
  const [loading, setLoading] = useState(false);
  const itemsRef = useRef<ReminderOut[]>([]);
  const retryProgressBaseRef = useRef<Record<string, { nextAttemptIso: string; baseMs: number }>>({});
  const [exitingIds, setExitingIds] = useState<Set<string>>(() => new Set());
  const exitTimersRef = useRef<Record<string, number>>({});
  const [tab, setTab] = useState<"active" | "history">("active");
  const [activePage, setActivePage] = useState(1);
  const [historyPage, setHistoryPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState("");
  const swipeRef = useRef<HTMLDivElement | null>(null);
  const activePanelRef = useRef<HTMLDivElement | null>(null);
  const historyPanelRef = useRef<HTMLDivElement | null>(null);
  const swipeDragRef = useRef<{ pointerId: number | null; startX: number; startY: number } | null>(null);
  const [swipeHeight, setSwipeHeight] = useState<number | null>(null);
  const [createModal, setCreateModal] = useState<ModalState>("closed");
  const [editModal, setEditModal] = useState<ModalState>("closed");
  const [confirmModal, setConfirmModal] = useState<ModalState>("closed");
  const [activityModal, setActivityModal] = useState<ModalState>("closed");
  const [confirmAction, setConfirmAction] = useState<"stop" | "delete">("stop");
  const [confirmReminder, setConfirmReminder] = useState<ReminderOut | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingReminder, setEditingReminder] = useState<ReminderOut | null>(null);
  const [activityReminder, setActivityReminder] = useState<ReminderOut | null>(null);
  const [activityItems, setActivityItems] = useState<ReminderActivityOut[]>([]);
  const [activityLoading, setActivityLoading] = useState(false);
  const [activityError, setActivityError] = useState<unknown>(null);
  const [createMinTime, setCreateMinTime] = useState<string>("");
  const [createError, setCreateError] = useState<unknown>(null);
  const [editError, setEditError] = useState<unknown>(null);
  const [accountPhone, setAccountPhone] = useState<string | null>(null);

  const todayDate = useMemo(() => toLocalDateTimePartsFromDate(new Date(), utcSetting).date, [utcSetting]);

  const formatIsoForUtcSetting = useCallback(
    (iso: string | null | undefined) => {
      if (!iso) return "—";
      const d = new Date(normalizeIsoForDateParsing(iso));
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleString(undefined, {
        year: "numeric",
        month: "short",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: utcSetting === "utc" ? "UTC" : undefined,
      });
    },
    [utcSetting],
  );

  const toUtcIsoFromPickerValue = useCallback(
    (value: string) => {
      if (utcSetting !== "utc") return toUtcIsoFromDatetimeLocal(value);
      const v = value.trim();
      if (!v) return null;
      const [datePart, timePart] = v.split("T");
      if (!datePart || !timePart) return null;
      const [y, m, d] = datePart.split("-").map((x) => Number(x));
      const [hh, mm] = timePart.split(":").map((x) => Number(x));
      if (![y, m, d, hh, mm].every((n) => Number.isFinite(n))) return null;
      const dt = new Date(Date.UTC(y, m - 1, d, hh, mm, 0, 0));
      if (Number.isNaN(dt.getTime())) return null;
      return dt.toISOString();
    },
    [utcSetting],
  );


  const defaultTitle = t("reminder_default_title");
  const defaultMessage = t("reminder_default_message");
  const prevDefaultsRef = useRef({ title: defaultTitle, message: defaultMessage });

  const [title, setTitle] = useState(() => defaultTitle);
  const [message, setMessage] = useState(() => defaultMessage);
  const [phone, setPhone] = useState("");
  const [recurrenceEnabled, setRecurrenceEnabled] = useState(false);
  const [recurrenceTime, setRecurrenceTime] = useState(() => formatSecondsToTimeValue(3600));
  const [scheduledDate, setScheduledDate] = useState<string>(() => {
    const d = new Date(Date.now() + 5 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  });
  const [scheduledTime, setScheduledTime] = useState<string>(() => {
    const d = new Date(Date.now() + 5 * 60 * 1000);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [attempted, setAttempted] = useState(false);
  const [touched, setTouched] = useState({
    title: false,
    message: false,
    phone: false,
    recurrenceSeconds: false,
    scheduledDate: false,
    scheduledTime: false,
  });

  const [editTitle, setEditTitle] = useState("");
  const [editMessage, setEditMessage] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editRecurrenceEnabled, setEditRecurrenceEnabled] = useState(false);
  const [editRecurrenceTime, setEditRecurrenceTime] = useState(() => formatSecondsToTimeValue(3600));
  const [editScheduledDate, setEditScheduledDate] = useState("");
  const [editScheduledTime, setEditScheduledTime] = useState("");
  const [editAttempted, setEditAttempted] = useState(false);
  const [editTouched, setEditTouched] = useState({
    title: false,
    message: false,
    phone: false,
    recurrenceSeconds: false,
    scheduledDate: false,
    scheduledTime: false,
  });

  useEffect(() => {
    const prevDefaults = prevDefaultsRef.current;
    setTitle((prev) => (prev === prevDefaults.title ? defaultTitle : prev));
    setMessage((prev) => (prev === prevDefaults.message ? defaultMessage : prev));
    prevDefaultsRef.current = { title: defaultTitle, message: defaultMessage };
  }, [defaultMessage, defaultTitle]);

  const scheduledForLocal = useMemo(() => {
    const date = scheduledDate.trim();
    const time = scheduledTime.trim();
    if (!date || !time) return "";
    return `${date}T${time}`;
  }, [scheduledDate, scheduledTime]);

  const editScheduledForLocal = useMemo(() => {
    const date = editScheduledDate.trim();
    const time = editScheduledTime.trim();
    if (!date || !time) return "";
    return `${date}T${time}`;
  }, [editScheduledDate, editScheduledTime]);

  const editScheduleLocked = useMemo(() => {
    if (!editingReminder) return false;
    if (typeof editingReminder.recurrence_interval_seconds !== "number") return false;
    const firstTime = new Date(normalizeIsoForDateParsing(editingReminder.scheduled_for_utc)).getTime();
    if (Number.isNaN(firstTime)) return false;
    return Date.now() > firstTime;
  }, [editingReminder]);

  const editScheduleLockedMessage = editScheduleLocked
    ? t("reminder_edit_schedule_locked_message")
    : undefined;

  const load = useCallback(
    async (arg?: unknown) => {
      const opts = arg && typeof arg === "object" && "showLoading" in arg ? (arg as { showLoading?: boolean }) : undefined;
      const shouldShowLoading = opts?.showLoading !== false;
      if (shouldShowLoading) setLoading(true);
      try {
        const qs = toQueryString({ limit: 100, offset: 0, sort: "latest" });
        const data = await api.request<ReminderOut[]>(`/api/reminders${qs}`);
        const sorted = data.slice().sort(compareRemindersNewestFirst);
        setItems(sorted);
        itemsRef.current = sorted;
      } catch (err) {
        onError(err);
      } finally {
        if (shouldShowLoading) setLoading(false);
      }
    },
    [api, onError],
  );

  const markExiting = useCallback(
    (id: string) => {
      setExitingIds((prev) => {
        if (prev.has(id)) return prev;
        const next = new Set(prev);
        next.add(id);
        return next;
      });
      if (exitTimersRef.current[id]) return;
      exitTimersRef.current[id] = window.setTimeout(() => {
        delete exitTimersRef.current[id];
        setExitingIds((prev) => {
          if (!prev.has(id)) return prev;
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        void load();
      }, 280);
    },
    [load],
  );

  useEffect(() => {
    return () => {
      for (const t of Object.values(exitTimersRef.current)) window.clearTimeout(t);
      exitTimersRef.current = {};
    };
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    itemsRef.current = items;
  }, [items]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const me = await api.request<{ phone_number?: string | null }>("/api/auth/me");
        const nextPhone =
          typeof me.phone_number === "string" && me.phone_number.trim() ? me.phone_number.trim() : null;
        if (!alive) return;
        setAccountPhone(nextPhone);
        if (nextPhone) setPhone((prev) => (prev.trim() ? prev : nextPhone));
      } catch {
        if (!alive) return;
        setAccountPhone(null);
      }
    })();
    return () => {
      alive = false;
    };
  }, [api]);

  useEffect(() => {
    if (!token) return;
    if (typeof window === "undefined") return;

    const base = process.env.NEXT_PUBLIC_BACKEND_URL || window.location.origin;
    const buildWsUrl = () => {
      const u = new URL(base);
      u.protocol = u.protocol === "https:" ? "wss:" : "ws:";
      u.pathname = "/api/reminders/ws";
      u.search = `token=${encodeURIComponent(token)}`;
      return u.toString();
    };

    let ws: WebSocket | null = null;
    let pingTimer: number | null = null;
    let reconnectTimer: number | null = null;
    let reconnectMs = 250;
    let alive = true;

    const cleanup = () => {
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      pingTimer = null;
      reconnectTimer = null;
      if (ws) {
        try {
          ws.close();
        } catch {}
      }
      ws = null;
    };

    const connect = () => {
      if (!alive) return;
      cleanup();
      ws = new WebSocket(buildWsUrl());
      ws.onopen = () => {
        reconnectMs = 250;
        pingTimer = window.setInterval(() => {
          if (!ws || ws.readyState !== WebSocket.OPEN) return;
          ws.send("ping");
        }, 25000);
      };
      ws.onmessage = (ev) => {
        if (typeof ev.data !== "string") return;
        if (ev.data === "pong") return;
        let payload: unknown;
        try {
          payload = JSON.parse(ev.data) as unknown;
        } catch {
          return;
        }
        if (!payload || typeof payload !== "object") return;
        const obj = payload as { type?: unknown; reminder?: unknown };
        if (obj.type !== "reminder_updated" || !obj.reminder || typeof obj.reminder !== "object") return;
        const r = obj.reminder as ReminderOut;
        if (!r.id) return;
        const prev = itemsRef.current.find((x) => x.id === r.id);
        const prevWasActive = Boolean(
          prev &&
            !prev.deleted_at_utc &&
            (prev.status === "scheduled" ||
              prev.status === "calling" ||
              (prev.status === "failed" && Boolean(prev.next_attempt_at_utc))),
        );
        const nextIsFinalFail = r.status === "failed" && !r.next_attempt_at_utc;
        if (prev && prev.status !== "completed" && r.status === "completed" && !prev.deleted_at_utc) {
          markExiting(r.id);
        } else if (prevWasActive && nextIsFinalFail && !prev?.deleted_at_utc) {
          markExiting(r.id);
        }
        if (r.next_attempt_at_utc) {
          const current = retryProgressBaseRef.current[r.id];
          if (!current || current.nextAttemptIso !== r.next_attempt_at_utc) {
            retryProgressBaseRef.current[r.id] = { nextAttemptIso: r.next_attempt_at_utc, baseMs: Date.now() };
          }
        } else {
          delete retryProgressBaseRef.current[r.id];
        }
        setItems((prevList) => {
          const idx = prevList.findIndex((x) => x.id === r.id);
          const next = idx === -1 ? [r, ...prevList] : prevList.map((x, i) => (i === idx ? r : x));
          next.sort(compareRemindersNewestFirst);
          return next;
        });
      };
      ws.onclose = () => {
        if (!alive) return;
        if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
        reconnectTimer = window.setTimeout(() => connect(), reconnectMs);
        reconnectMs = Math.min(5000, Math.floor(reconnectMs * 1.8));
      };
      ws.onerror = () => {};
    };

    connect();

    return () => {
      alive = false;
      cleanup();
    };
  }, [markExiting, token]);

  useEffect(() => {
    if (createModal !== "open" && editModal !== "open") return;
    return scheduleInitUiPickers();
  }, [createModal, editModal]);

  useEffect(() => {
    if (createModal === "closed" && editModal === "closed" && confirmModal === "closed" && activityModal === "closed") return;
    return lockBodyScroll();
  }, [activityModal, confirmModal, createModal, editModal]);

  const openCreate = useCallback(() => {
    const nowPlus5 = toLocalDateTimePartsFromDate(new Date(Date.now() + 5 * 60 * 1000), utcSetting);
    const today = toLocalDateTimePartsFromDate(new Date(), utcSetting).date;
    const minTime =
      nowPlus5.date === today ? toLocalDateTimePartsFromDate(new Date(Date.now() + 60 * 1000), utcSetting).time : "";
    if (accountPhone) setPhone(accountPhone);
    setScheduledDate(nowPlus5.date);
    setScheduledTime(nowPlus5.time);
    setCreateMinTime(minTime);
    setCreateError(null);
    setAttempted(false);
    setTouched({
      title: false,
      message: false,
      phone: false,
      recurrenceSeconds: false,
      scheduledDate: false,
      scheduledTime: false,
    });
    setCreateModal("open");
  }, [accountPhone, utcSetting]);

  const closeCreate = useCallback(() => {
    setCreateError(null);
    setCreateModal((prev) => (prev === "open" ? "closing" : prev));
  }, []);

  const openEdit = useCallback((r: ReminderOut) => {
    const parts = toLocalDateTimeParts(r.scheduled_for_utc, utcSetting);
    setEditingReminder(r);
    setEditingId(r.id);
    setEditError(null);
    setEditAttempted(false);
    setEditTouched({
      title: false,
      message: false,
      phone: false,
      recurrenceSeconds: false,
      scheduledDate: false,
      scheduledTime: false,
    });
    setEditTitle(r.title ?? "");
    setEditMessage(r.message ?? "");
    setEditPhone(r.phone_number ?? "");
    const recurrenceSeconds = r.recurrence_interval_seconds;
    const enabled = typeof recurrenceSeconds === "number";
    setEditRecurrenceEnabled(enabled);
    setEditRecurrenceTime(formatSecondsToTimeValue(typeof recurrenceSeconds === "number" ? recurrenceSeconds : 3600));
    setEditScheduledDate(parts.date);
    setEditScheduledTime(parts.time);
    setEditModal("open");
  }, [utcSetting]);

  const closeEdit = useCallback(() => {
    setEditError(null);
    setEditModal((prev) => (prev === "open" ? "closing" : prev));
  }, []);

  const closeConfirm = useCallback(() => {
    setConfirmModal((prev) => (prev === "open" ? "closing" : prev));
  }, []);

  const finishCloseCreate = useCallback(() => {
    setCreateModal("closed");
  }, []);

  const finishCloseEdit = useCallback(() => {
    setEditModal("closed");
    setEditingId(null);
    setEditingReminder(null);
  }, []);

  const finishCloseConfirm = useCallback(() => {
    setConfirmModal("closed");
    setConfirmReminder(null);
  }, []);

  const finishCloseActivity = useCallback(() => {
    setActivityModal("closed");
    setActivityReminder(null);
    setActivityItems([]);
    setActivityError(null);
    setActivityLoading(false);
  }, []);

  useCloseAfterDelay(createModal, finishCloseCreate);
  useCloseAfterDelay(editModal, finishCloseEdit);
  useCloseAfterDelay(confirmModal, finishCloseConfirm);
  useCloseAfterDelay(activityModal, finishCloseActivity);

  const loadActivity = useCallback(
    async (reminderId: string) => {
      setActivityError(null);
      setActivityLoading(true);
      try {
        const data = await api.request<ReminderActivityOut[]>(`/api/reminders/${reminderId}/activity`);
        setActivityItems(Array.isArray(data) ? data : []);
      } catch (err) {
        setActivityError(err);
      } finally {
        setActivityLoading(false);
      }
    },
    [api],
  );

  const openActivity = useCallback(
    (r: ReminderOut) => {
      setActivityReminder(r);
      setActivityItems([]);
      setActivityError(null);
      setActivityModal("open");
      void loadActivity(r.id);
    },
    [loadActivity],
  );

  const closeActivity = useCallback(() => {
    setActivityModal((prev) => (prev === "open" ? "closing" : prev));
  }, []);

  const openConfirmStop = useCallback((r: ReminderOut) => {
    setConfirmAction("stop");
    setConfirmReminder(r);
    setConfirmModal("open");
  }, []);

  const openConfirmDelete = useCallback((r: ReminderOut) => {
    setConfirmAction("delete");
    setConfirmReminder(r);
    setConfirmModal("open");
  }, []);

  const confirmReminderAction = useCallback(async () => {
    if (!confirmReminder) return;
    setLoading(true);
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      await minDelay;
      if (confirmAction === "delete") {
        await api.request<void>(`/api/reminders/${confirmReminder.id}`, { method: "DELETE" });
      } else {
        await api.request<void>(`/api/reminders/${confirmReminder.id}/stop`, { method: "POST" });
      }
      await load({ showLoading: false });
      setConfirmModal("closing");
    } catch (err) {
      onError(err);
    } finally {
      setLoading(false);
    }
  }, [api, confirmAction, confirmReminder, load, onError]);

  const createReminder = useCallback(async () => {
    setAttempted(true);
    setCreateError(null);
    const titleIssueNow = getRequiredIssue(title, t("field_title"), t);
    const messageIssueNow = getRequiredIssue(message, t("field_message"), t);
    const phoneIssueNow = getPhoneIssue(phone, true, t);
    const recurrenceIssueNow = getRecurrenceIssue(recurrenceEnabled, recurrenceTime, t);
    const scheduled_for_utc = toUtcIsoFromPickerValue(scheduledForLocal);
    const scheduledIssueNow = scheduled_for_utc ? null : t("validation_scheduled_time_required");
    if (titleIssueNow || messageIssueNow || phoneIssueNow || recurrenceIssueNow || scheduledIssueNow) return;
    setLoading(true);
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      await minDelay;
      const recurrence_interval_seconds = recurrenceEnabled ? parseTimeValueToSeconds(recurrenceTime) : null;
      await api.request<ReminderOut>("/api/reminders", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          message: message.trim(),
          phone_number: phone.trim(),
          recurrence_interval_seconds:
            recurrence_interval_seconds !== null && Number.isFinite(recurrence_interval_seconds) ? recurrence_interval_seconds : null,
          scheduled_for_utc,
        }),
      });
      await load({ showLoading: false });
      setCreateModal("closing");
    } catch (err) {
      setCreateError(err);
    } finally {
      setLoading(false);
    }
  }, [api, load, message, phone, recurrenceEnabled, recurrenceTime, scheduledForLocal, t, title, toUtcIsoFromPickerValue]);

  const updateReminder = useCallback(async () => {
    if (!editingId || !editingReminder) return;
    setEditError(null);
    setEditAttempted(true);
    const titleIssueNow = getRequiredIssue(editTitle, t("field_title"), t);
    const messageIssueNow = getRequiredIssue(editMessage, t("field_message"), t);
    const phoneIssueNow = getPhoneIssue(editPhone, true, t);
    const recurrenceIssueNow = editScheduleLocked ? null : getRecurrenceIssue(editRecurrenceEnabled, editRecurrenceTime, t);
    const scheduled_for_utc = editScheduleLocked ? editingReminder.scheduled_for_utc : toUtcIsoFromPickerValue(editScheduledForLocal);
    const scheduledIssueNow = editScheduleLocked ? null : scheduled_for_utc ? null : t("validation_scheduled_time_required");
    if (titleIssueNow || messageIssueNow || phoneIssueNow || recurrenceIssueNow || scheduledIssueNow) return;
    setLoading(true);
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      const recurrence_interval_seconds = editRecurrenceEnabled ? parseTimeValueToSeconds(editRecurrenceTime) : null;
      await api.request<ReminderOut>(`/api/reminders/${editingId}`, {
        method: "PUT",
        body: JSON.stringify({
          title: editTitle.trim(),
          message: editMessage.trim(),
          phone_number: editPhone.trim(),
          recurrence_interval_seconds:
            recurrence_interval_seconds !== null && Number.isFinite(recurrence_interval_seconds) ? recurrence_interval_seconds : null,
          scheduled_for_utc,
        }),
      });
      await minDelay;
      setEditModal("closing");
      await load({ showLoading: false });
    } catch (err) {
      await minDelay;
      setEditError(err);
    } finally {
      setLoading(false);
    }
  }, [
    api,
    editMessage,
    editPhone,
    editRecurrenceEnabled,
    editRecurrenceTime,
    editScheduledForLocal,
    editTitle,
    editScheduleLocked,
    editingId,
    editingReminder,
    load,
    t,
    toUtcIsoFromPickerValue,
  ]);

  const titleIssue = getRequiredIssue(title, t("field_title"), t);
  const messageIssue = getRequiredIssue(message, t("field_message"), t);
  const phoneIssue = getPhoneIssue(phone, true, t);
  const recurrenceIssue = getRecurrenceIssue(recurrenceEnabled, recurrenceTime, t);
  const scheduledIssue = toUtcIsoFromPickerValue(scheduledForLocal) ? null : t("validation_scheduled_time_required");

  const editTitleIssue = getRequiredIssue(editTitle, t("field_title"), t);
  const editMessageIssue = getRequiredIssue(editMessage, t("field_message"), t);
  const editPhoneIssue = getPhoneIssue(editPhone, true, t);
  const editRecurrenceIssue = editScheduleLocked ? null : getRecurrenceIssue(editRecurrenceEnabled, editRecurrenceTime, t);
  const editScheduledIssue = editScheduleLocked ? null : toUtcIsoFromPickerValue(editScheduledForLocal) ? null : t("validation_scheduled_time_required");

  const showTitleIssue = attempted || touched.title;
  const showMessageIssue = attempted || touched.message;
  const showPhoneIssue = attempted || touched.phone;
  const showRecurrenceIssue = attempted || touched.recurrenceSeconds;
  const showScheduledIssue = attempted || touched.scheduledDate || touched.scheduledTime;

  const showEditTitleIssue = editAttempted || editTouched.title;
  const showEditMessageIssue = editAttempted || editTouched.message;
  const showEditPhoneIssue = editAttempted || editTouched.phone;
  const showEditRecurrenceIssue = editAttempted || editTouched.recurrenceSeconds;
  const showEditScheduledIssue = editAttempted || editTouched.scheduledDate || editTouched.scheduledTime;

  const filteredItems = useMemo(() => {
    const q = searchDraft.trim().toLowerCase();
    if (!q) return items;
    return items.filter((r) => {
      const title = typeof r.title === "string" ? r.title : "";
      const message = typeof r.message === "string" ? r.message : "";
      const phoneNumber = typeof r.phone_number === "string" ? r.phone_number : "";
      const hay = `${title}\n${message}\n${phoneNumber}`.toLowerCase();
      return hay.includes(q);
    });
  }, [items, searchDraft]);

  const activeItems = useMemo(
    () =>
      filteredItems.filter(
        (r) =>
          !r.deleted_at_utc &&
          (r.status === "scheduled" ||
            r.status === "calling" ||
            (r.status === "failed" && Boolean(r.next_attempt_at_utc)) ||
            ((r.status === "completed" || (r.status === "failed" && !r.next_attempt_at_utc)) && exitingIds.has(r.id))),
      ),
    [exitingIds, filteredItems],
  );
  const historyItems = useMemo(
    () =>
      filteredItems.filter(
        (r) =>
          !exitingIds.has(r.id) &&
          (Boolean(r.deleted_at_utc) ||
            r.status === "completed" ||
            r.status === "stopped" ||
            (r.status === "failed" && !r.next_attempt_at_utc)),
      ),
    [exitingIds, filteredItems],
  );

  const activePageSize = 5;
  const activePageCount = useMemo(() => Math.max(1, Math.ceil(activeItems.length / activePageSize)), [activeItems.length]);
  const pagedActiveItems = useMemo(() => {
    const start = (activePage - 1) * activePageSize;
    return activeItems.slice(start, start + activePageSize);
  }, [activeItems, activePage]);

  useEffect(() => {
    setActivePage((prev) => (prev > activePageCount ? activePageCount : prev));
  }, [activePageCount]);

  const historyPageSize = 5;
  const historyPageCount = useMemo(() => Math.max(1, Math.ceil(historyItems.length / historyPageSize)), [historyItems.length]);
  const pagedHistoryItems = useMemo(() => {
    const start = (historyPage - 1) * historyPageSize;
    return historyItems.slice(start, start + historyPageSize);
  }, [historyItems, historyPage]);

  useEffect(() => {
    setHistoryPage((prev) => (prev > historyPageCount ? historyPageCount : prev));
  }, [historyPageCount]);

  useEffect(() => {
    const panel = tab === "active" ? activePanelRef.current : historyPanelRef.current;
    if (!panel) return;

    const measure = () => {
      const next = panel.offsetHeight;
      if (!next) return;
      setSwipeHeight(next);
    };

    const raf = window.requestAnimationFrame(measure);

    if (typeof ResizeObserver === "undefined") {
      return () => window.cancelAnimationFrame(raf);
    }

    const ro = new ResizeObserver(() => measure());
    ro.observe(panel);
    return () => {
      window.cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [tab, pagedActiveItems.length, pagedHistoryItems.length]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (createModal === "open") closeCreate();
        if (editModal === "open") closeEdit();
        if (activityModal === "open") closeActivity();
        if (confirmModal === "open") closeConfirm();
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const target = e.target;
      const isEditableTarget =
        target instanceof HTMLElement &&
        (target.isContentEditable || Boolean(target.closest('input, textarea, select, [contenteditable="true"]')));
      if (isEditableTarget) return;

      if (
        createModal !== "closed" ||
        editModal !== "closed" ||
        confirmModal !== "closed" ||
        activityModal !== "closed"
      )
        return;

      if (e.key === "n" || e.key === "a") {
        e.preventDefault();
        openCreate();
        return;
      }

      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setTab("active");
        return;
      }

      if (e.key === "ArrowRight") {
        e.preventDefault();
        setTab("history");
        return;
      }

      if (e.key === "PageUp") {
        if (tab === "active") {
          if (activeItems.length === 0) return;
          e.preventDefault();
          setActivePage((p) => Math.max(1, p - 1));
        } else {
          if (historyItems.length === 0) return;
          e.preventDefault();
          setHistoryPage((p) => Math.max(1, p - 1));
        }
        return;
      }

      if (e.key === "PageDown") {
        if (tab === "active") {
          if (activeItems.length === 0) return;
          e.preventDefault();
          setActivePage((p) => Math.min(activePageCount, p + 1));
        } else {
          if (historyItems.length === 0) return;
          e.preventDefault();
          setHistoryPage((p) => Math.min(historyPageCount, p + 1));
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    activePageCount,
    activeItems.length,
    activityModal,
    closeConfirm,
    closeCreate,
    closeEdit,
    closeActivity,
    confirmModal,
    createModal,
    editModal,
    historyPageCount,
    historyItems.length,
    openCreate,
    tab,
  ]);

  const openConfirmFromCard = useCallback(
    (action: "stop" | "delete", r: ReminderOut) => {
      if (action === "stop") openConfirmStop(r);
      else openConfirmDelete(r);
    },
    [openConfirmDelete, openConfirmStop],
  );

  const canGoPrevActive = tab === "active" && activePage > 1;
  const canGoNextActive = tab === "active" && activePage < activePageCount;
  const canGoPrevHistory = tab === "history" && historyPage > 1;
  const canGoNextHistory = tab === "history" && historyPage < historyPageCount;

  const getPageTokens = (page: number, pageCount: number): Array<number | "ellipsis"> => {
    const safePage = Math.min(Math.max(1, page), Math.max(1, pageCount));
    const first = 1;
    const last = Math.max(1, pageCount);
    const uniquePages = Array.from(new Set([first, safePage, last])).sort((a, b) => a - b);
    const out: Array<number | "ellipsis"> = [];
    for (let i = 0; i < uniquePages.length; i++) {
      const p = uniquePages[i];
      const prev = uniquePages[i - 1];
      if (typeof prev === "number" && p - prev > 1) out.push("ellipsis");
      out.push(p);
    }
    return out;
  };

  const PaginationBar = ({
    page,
    pageCount,
    canPrev,
    canNext,
    onPageChange,
  }: {
    page: number;
    pageCount: number;
    canPrev: boolean;
    canNext: boolean;
    onPageChange: (next: number) => void;
  }) => {
    const tokens = getPageTokens(page, pageCount);
    const items: Array<
      | { kind: "button"; label: string; ariaLabel: string; disabled: boolean; active?: boolean; onClick: () => void }
      | { kind: "ellipsis" }
    > = [
      {
        kind: "button",
        label: "<",
        ariaLabel: t("pagination_prev_page"),
        disabled: !canPrev,
        onClick: () => onPageChange(Math.max(1, page - 1)),
      },
      ...tokens.map((token) =>
        token === "ellipsis"
          ? ({ kind: "ellipsis" } as const)
          : ({
              kind: "button",
              label: String(token),
              ariaLabel: t("pagination_page_aria", { page: token }),
              disabled: false,
              active: token === page,
              onClick: () => onPageChange(token),
            } as const),
      ),
      {
        kind: "button",
        label: ">",
        ariaLabel: t("pagination_next_page"),
        disabled: !canNext,
        onClick: () => onPageChange(Math.min(pageCount, page + 1)),
      },
    ];

    return (
      <div className="inline-flex items-center justify-center">
        {items.map((item, idx) => {
          const isFirst = idx === 0;
          const isLast = idx === items.length - 1;
          const joinClass = isFirst ? "" : "-ml-[2px]";
          const radiusClass = isFirst
            ? "!rounded-l-[var(--radius-md)] !rounded-r-none"
            : isLast
              ? "!rounded-r-[var(--radius-md)] !rounded-l-none"
              : "!rounded-none";

          if (item.kind === "ellipsis") {
            return (
              <span
                key={`ellipsis-${idx}`}
                className={cx(
                  joinClass,
                  radiusClass,
                  "inline-flex items-center justify-center select-none",
                  "border-2 border-transparent",
                  "px-[1.1rem] py-[0.55rem]",
                  "text-[0.9rem] font-semibold leading-none text-[color:var(--muted)]",
                )}
                aria-hidden="true"
              >
                …
              </span>
            );
          }

          return (
            <button
              key={`${item.label}-${idx}`}
              type="button"
              className={cx(
                joinClass,
                radiusClass,
                "ui-button ui-button-sm justify-center",
                item.active ? "ui-button-primary" : "ui-button-secondary",
                item.disabled ? "opacity-[0.72] border-dashed" : "",
              )}
              onClick={item.onClick}
              disabled={item.disabled}
              aria-label={item.ariaLabel}
              aria-current={item.active ? "page" : undefined}
              data-tooltip={item.label === "<" ? t("pagination_prev_tooltip") : item.label === ">" ? t("pagination_next_tooltip") : undefined}
              data-tooltip-color={item.label === "<" || item.label === ">" ? "blue" : undefined}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    );
  };

  return (
    <div className="ui-dashboard-card">
      <div className="ui-fab-corner">
        <button
          type="button"
          className="ui-button ui-button-success ui-fab-button"
          onClick={() => {
            if (loading) return;
            if (createModal !== "closed" || editModal !== "closed" || confirmModal !== "closed") return;
            openCreate();
          }}
          disabled={loading || createModal !== "closed" || editModal !== "closed" || confirmModal !== "closed"}
          aria-label={t("reminders_add_reminder")}
          data-tooltip={t("reminders_add_reminder_hotkey")}
          data-tooltip-color="green"
        >
          <IconPlus />
        </button>
      </div>
      <div className="ui-row items-start justify-between ui-gap-3">
        <div>
          <div className="ui-row items-center ui-gap-2">
            <div className="ui-title-3">{t("reminders_title")}</div>
          </div>
          <div className="ui-text-sm ui-space-top-1 text-[color:var(--muted)]">{t("reminders_subtitle")}</div>
        </div>
        <button
          type="button"
          className="ui-icon-plain ui-icon-plain-success"
          onClick={() => {
            if (loading) return;
            if (createModal !== "closed" || editModal !== "closed" || confirmModal !== "closed") return;
            openCreate();
          }}
          disabled={loading}
          aria-label={t("reminder_create_title")}
          data-tooltip={t("reminders_add_reminder_hotkey")}
          data-tooltip-color="green"
        >
          <IconPlus />
        </button>
      </div>

      <div className="ui-stack ui-gap-3">
        <div className="ui-row ui-wrap items-center ui-gap-2">
          <div className="w-full">
            <TextField label="" value={searchDraft} onValueChange={setSearchDraft} placeholder={t("common_search_placeholder")} icon={<IconSearch />} clearable />
          </div>
        </div>

        <div className="w-full grid grid-cols-2">
          <SegmentedTabButton
            active={tab === "active"}
            onClick={() => setTab("active")}
            disabled={loading}
            side="left"
            tooltip={t("reminders_tabs_switch")}
            tooltipColor="blue"
          >
            {t("reminders_tab_active")} ({activeItems.length})
          </SegmentedTabButton>
          <SegmentedTabButton
            active={tab === "history"}
            onClick={() => setTab("history")}
            disabled={loading}
            side="right"
            tooltip={t("reminders_tabs_switch")}
            tooltipColor="blue"
          >
            {t("reminders_tab_history")} ({historyItems.length})
          </SegmentedTabButton>
        </div>

        {tab === "active" ? (
          activeItems.length > 0 ? (
            <div className="ui-row items-center justify-center">
              <PaginationBar
                page={activePage}
                pageCount={activePageCount}
                canPrev={canGoPrevActive}
                canNext={canGoNextActive}
                onPageChange={(next) => setActivePage(next)}
              />
            </div>
          ) : null
        ) : historyItems.length > 0 ? (
          <div className="ui-row items-center justify-center">
            <PaginationBar
              page={historyPage}
              pageCount={historyPageCount}
              canPrev={canGoPrevHistory}
              canNext={canGoNextHistory}
              onPageChange={(next) => setHistoryPage(next)}
            />
          </div>
        ) : null}

        <div className="ui-tab-swipe-holder" style={swipeHeight ? { height: `${swipeHeight}px` } : undefined}>
          <div
            ref={swipeRef}
            className="ui-swipe ui-swipe-dashboard"
            data-mode={tab}
            style={swipeHeight ? { height: `${swipeHeight}px` } : undefined}
            onPointerDown={(e) => {
              if (loading) return;
              if (
                createModal !== "closed" ||
                editModal !== "closed" ||
                confirmModal !== "closed" ||
                activityModal !== "closed"
              )
                return;
              if (e.pointerType === "mouse" && e.button !== 0) return;
              if (e.target instanceof Element) {
                const interactive = e.target.closest('button, a, input, textarea, select, [role="button"], [data-no-swipe]');
                if (interactive) return;
              }
              swipeDragRef.current = { pointerId: e.pointerId, startX: e.clientX, startY: e.clientY };
              if (e.pointerType !== "mouse") (e.currentTarget as HTMLDivElement).setPointerCapture(e.pointerId);
            }}
            onPointerUp={(e) => {
              const st = swipeDragRef.current;
              if (!st || st.pointerId !== e.pointerId) return;
              swipeDragRef.current = null;
              const dx = e.clientX - st.startX;
              const dy = e.clientY - st.startY;
              if (Math.abs(dx) < 60) return;
              if (Math.abs(dx) < Math.abs(dy) * 1.2) return;
              if (dx < 0) setTab("history");
              else setTab("active");
            }}
            onPointerCancel={(e) => {
              const st = swipeDragRef.current;
              if (!st || st.pointerId !== e.pointerId) return;
              swipeDragRef.current = null;
            }}
          >
            <div className="ui-swipe-track">
              <div ref={activePanelRef} className="ui-swipe-panel panel-active">
                <div className="ui-stack ui-gap-3">
                  {pagedActiveItems.length === 0 ? <div className="ui-empty-state">{t("reminders_empty_active")}</div> : null}
                  {pagedActiveItems.map((r) => {
                    const isActive =
                      !r.deleted_at_utc &&
                      (r.status === "scheduled" ||
                        r.status === "calling" ||
                        (r.status === "failed" && Boolean(r.next_attempt_at_utc)));
                    return (
                      <ReminderCard
                        key={r.id}
                        reminder={r}
                        formatIsoForDisplay={formatIsoForUtcSetting}
                        disabled={loading}
                        showProgress={isActive}
                        retryProgressBaseMs={retryProgressBaseRef.current[r.id]?.baseMs}
                        onActivity={() => openActivity(r)}
                        onEdit={() => openEdit(r)}
                        onStop={isActive ? () => openConfirmFromCard("stop", r) : undefined}
                        onDelete={isActive ? undefined : () => openConfirmFromCard("delete", r)}
                      />
                    );
                  })}
                </div>
              </div>
              <div ref={historyPanelRef} className="ui-swipe-panel panel-history">
                <div className="ui-stack ui-gap-3">
                  {pagedHistoryItems.length === 0 ? <div className="ui-empty-state">{t("reminders_empty_history")}</div> : null}
                  {pagedHistoryItems.map((r) => {
                    const badge =
                      r.status === "completed"
                        ? { text: t("reminder_badge_success"), tone: "success" as const }
                        : r.status === "stopped" || Boolean(r.deleted_at_utc)
                          ? { text: t("reminder_badge_canceled"), tone: "warning" as const }
                          : r.status === "failed"
                            ? { text: t("reminder_badge_error"), tone: "danger" as const }
                            : null;
                    return (
                      <ReminderCard
                        key={r.id}
                        reminder={r}
                        formatIsoForDisplay={formatIsoForUtcSetting}
                        disabled={loading}
                        statusBadge={badge}
                        onActivity={() => openActivity(r)}
                        onDelete={() => openConfirmFromCard("delete", r)}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>

        {tab === "active" ? (
          activeItems.length > 0 ? (
            <div className="ui-row items-center justify-center">
              <PaginationBar
                page={activePage}
                pageCount={activePageCount}
                canPrev={canGoPrevActive}
                canNext={canGoNextActive}
                onPageChange={(next) => setActivePage(next)}
              />
            </div>
          ) : null
        ) : historyItems.length > 0 ? (
          <div className="ui-row items-center justify-center">
            <PaginationBar
              page={historyPage}
              pageCount={historyPageCount}
              canPrev={canGoPrevHistory}
              canNext={canGoNextHistory}
              onPageChange={(next) => setHistoryPage(next)}
            />
          </div>
        ) : null}
      </div>

      {createModal !== "closed" ? (
        <ModalShell
          title={t("reminder_create_title")}
          subtitle={t("reminder_create_subtitle")}
          state={createModal}
          onClose={closeCreate}
          enableArrowKeyFocus
          footer={
            <>
              <ErrorBanner error={createError} onClear={() => setCreateError(null)} />
              <div className="ui-modal-footer">
                <DangerButton type="button" className="ui-button-sm" onClick={closeCreate} disabled={loading}>
                  {t("common_cancel")}
                </DangerButton>
                <button
                  type="button"
                  onClick={createReminder}
                  disabled={loading}
                  className={cx("ui-button ui-button-success ui-button-sm", loading ? "opacity-60" : "")}
                >
                  {loading ? (
                    <>
                      <Spinner className="text-white" />
                      {t("reminder_create_loading")}
                    </>
                  ) : (
                    t("common_create")
                  )}
                </button>
              </div>
            </>
          }
        >
          <div className="ui-stack ui-gap-4">
            <TextField
              label={t("field_title")}
              value={title}
              onValueChange={setTitle}
              onBlur={() => setTouched((prev) => ({ ...prev, title: true }))}
              issue={titleIssue}
              showValidation={showTitleIssue}
            />
            <TextField
              label={t("field_message")}
              value={message}
              onValueChange={setMessage}
              onBlur={() => setTouched((prev) => ({ ...prev, message: true }))}
              issue={messageIssue}
              showValidation={showMessageIssue}
            />
            <PhoneField
              label={t("field_phone_number")}
              value={phone}
              onValueChange={setPhone}
              onBlur={() => setTouched((prev) => ({ ...prev, phone: true }))}
              issue={phoneIssue}
              showValidation={showPhoneIssue}
            />
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] ui-gap-4">
              <PickerField
                kind="date"
                label={t("field_scheduled_date")}
                value={scheduledDate}
                onValueChange={setScheduledDate}
                onBlur={() => setTouched((prev) => ({ ...prev, scheduledDate: true }))}
                issue={scheduledIssue}
                showValidation={showScheduledIssue}
                min={todayDate}
              />
              <PickerField
                kind="time"
                label={t("field_time")}
                value={scheduledTime}
                onValueChange={setScheduledTime}
                onBlur={() => setTouched((prev) => ({ ...prev, scheduledTime: true }))}
                issue={scheduledIssue}
                showValidation={showScheduledIssue}
                min={createMinTime || undefined}
                clearable={false}
              />
            </div>
            <RecurrenceField
              enabled={recurrenceEnabled}
              onEnabledChange={setRecurrenceEnabled}
              timeValue={recurrenceTime}
              onTimeValueChange={setRecurrenceTime}
              onTouch={() => setTouched((prev) => ({ ...prev, recurrenceSeconds: true }))}
              issue={recurrenceIssue}
              showValidation={showRecurrenceIssue}
            />
          </div>
        </ModalShell>
      ) : null}

      {editModal !== "closed" ? (
        <ModalShell
          title={t("reminder_edit_title")}
          subtitle={t("reminder_edit_subtitle")}
          state={editModal}
          onClose={closeEdit}
          enableArrowKeyFocus
          footer={
            <>
              <ErrorBanner error={editError} onClear={() => setEditError(null)} />
              <div className="ui-modal-footer">
                <DangerButton type="button" className="ui-button-sm" onClick={closeEdit} disabled={loading}>
                  {t("common_cancel")}
                </DangerButton>
                <button
                  type="button"
                  onClick={updateReminder}
                  disabled={loading || !editingId}
                  className={cx("ui-button ui-button-primary ui-button-sm", loading ? "opacity-60" : "")}
                >
                  {loading ? (
                    <>
                      <Spinner className="text-white" />
                      {t("reminder_update_loading")}
                    </>
                  ) : (
                    t("common_save")
                  )}
                </button>
              </div>
            </>
          }
        >
          <div className="ui-stack ui-gap-4">
            <TextField
              label={t("field_title")}
              value={editTitle}
              onValueChange={setEditTitle}
              onBlur={() => setEditTouched((prev) => ({ ...prev, title: true }))}
              issue={editTitleIssue}
              showValidation={showEditTitleIssue}
            />
            <TextField
              label={t("field_message")}
              value={editMessage}
              onValueChange={setEditMessage}
              onBlur={() => setEditTouched((prev) => ({ ...prev, message: true }))}
              issue={editMessageIssue}
              showValidation={showEditMessageIssue}
            />
            <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] ui-gap-4">
              <PickerField
                kind="date"
                label={t("field_scheduled_date")}
                value={editScheduledDate}
                onValueChange={setEditScheduledDate}
                onBlur={() => setEditTouched((prev) => ({ ...prev, scheduledDate: true }))}
                issue={editScheduledIssue}
                showValidation={showEditScheduledIssue}
                min={todayDate}
                disabled={editScheduleLocked}
              />
              <PickerField
                kind="time"
                label={t("field_time")}
                value={editScheduledTime}
                onValueChange={setEditScheduledTime}
                onBlur={() => setEditTouched((prev) => ({ ...prev, scheduledTime: true }))}
                issue={editScheduledIssue}
                showValidation={showEditScheduledIssue}
                clearable={false}
                disabled={editScheduleLocked}
              />
            </div>
            <div className="grid grid-cols-1 ui-gap-4 sm:grid-cols-3">
              <div className="sm:col-span-1">
                <PhoneField
                  label={t("field_phone_number")}
                  value={editPhone}
                  onValueChange={setEditPhone}
                  onBlur={() => setEditTouched((prev) => ({ ...prev, phone: true }))}
                  issue={editPhoneIssue}
                  showValidation={showEditPhoneIssue}
                  disabled={editScheduleLocked}
                />
              </div>
              <div className="sm:col-span-2">
                <RecurrenceField
                  enabled={editRecurrenceEnabled}
                  onEnabledChange={setEditRecurrenceEnabled}
                  timeValue={editRecurrenceTime}
                  onTimeValueChange={setEditRecurrenceTime}
                  onTouch={() => setEditTouched((prev) => ({ ...prev, recurrenceSeconds: true }))}
                  issue={editRecurrenceIssue}
                  showValidation={showEditRecurrenceIssue}
                  disabled={editScheduleLocked}
                  message={editScheduleLockedMessage}
                  tone="error"
                />
              </div>
            </div>
          </div>
        </ModalShell>
      ) : null}

      {activityModal !== "closed" ? (
        <ModalShell
          title={t("reminder_activity_title")}
          subtitle={t("reminder_activity_subtitle")}
          state={activityModal}
          onClose={closeActivity}
          enableArrowKeyFocus
          footer={
            <>
              <ErrorBanner error={activityError} onClear={() => setActivityError(null)} />
              <div className="ui-modal-footer">
                <SecondaryButton type="button" className="ui-button-sm" onClick={closeActivity}>
                  {t("common_back")}
                </SecondaryButton>
              </div>
            </>
          }
        >
          <div className="ui-stack ui-gap-4">
            <div className="ui-card ui-card-strong !p-4">
              <div className="text-sm font-semibold truncate">{activityReminder?.title ?? "—"}</div>
              <div className="ui-text-sm ui-space-top-1 text-[color:var(--muted)]">
                {activityReminder ? formatIsoForUtcSetting(activityReminder.scheduled_for_utc) : "—"}
              </div>
            </div>

            <div className="ui-modal-divider" />

            {activityLoading ? (
              <div className="ui-row items-center ui-gap-2">
                <Spinner />
                <div className="ui-text-sm text-[color:var(--muted)]">{t("common_loading")}</div>
              </div>
            ) : activityError ? (
              <div className="ui-empty-state">{t("error_request_failed")}</div>
            ) : activityItems.length === 0 ? (
              <div className="ui-empty-state">{t("reminder_activity_empty")}</div>
            ) : (
              <div className="ui-stack ui-gap-3">
                {activityItems.map((ev) => {
                  const statusText = getActivityStatusText(ev.status, t);
                  const messageText = getActivityMessageText(ev, t, formatIsoForUtcSetting);
                  return (
                    <div key={ev.id} className="ui-card ui-card-strong !p-4">
                      <div className="ui-row ui-wrap items-start justify-between ui-gap-2">
                        <div className="text-sm font-semibold">{t(getActivityEventKey(ev.event_type))}</div>
                        <div className="text-xs text-[color:var(--muted)]">{formatIsoForUtcSetting(ev.created_at_utc)}</div>
                      </div>
                      {statusText ? <div className="ui-text-sm ui-space-top-1 text-[color:var(--muted)]">{statusText}</div> : null}
                      {messageText ? <div className="ui-text-sm ui-space-top-1">{messageText}</div> : null}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </ModalShell>
      ) : null}

      {confirmModal !== "closed" ? (
        <ModalShell
          title={confirmAction === "delete" ? t("reminder_confirm_delete_title") : t("reminder_confirm_cancel_title")}
          subtitle={confirmAction === "delete" ? t("reminder_confirm_delete_subtitle") : t("reminder_confirm_cancel_subtitle")}
          state={confirmModal}
          onClose={closeConfirm}
          enableArrowKeyFocus
          footer={
            <div className="ui-modal-footer">
              <SecondaryButton type="button" className="ui-button-sm" onClick={closeConfirm} disabled={loading}>
                {t("common_back")}
              </SecondaryButton>
              {confirmAction === "delete" ? (
                <DangerButton type="button" className="ui-button-sm" onClick={confirmReminderAction} disabled={loading}>
                  {loading ? (
                    <>
                      <Spinner className="text-white" />
                      {t("reminder_delete_loading")}
                    </>
                  ) : (
                    t("common_delete")
                  )}
                </DangerButton>
              ) : (
                <WarningButton type="button" className="ui-button-sm" onClick={confirmReminderAction} disabled={loading}>
                  {loading ? (
                    <>
                      <Spinner className="text-white" />
                      {t("reminder_cancel_loading")}
                    </>
                  ) : (
                    t("common_cancel")
                  )}
                </WarningButton>
              )}
            </div>
          }
        >
          <div className="ui-stack ui-gap-3">
            <div className="ui-card ui-card-strong !p-4">
              <div className="truncate text-sm font-semibold text-[color:var(--foreground)]">{confirmReminder?.title ?? "—"}</div>
              <div className="text-xs text-[color:var(--muted)]">{confirmReminder ? formatIsoForUtcSetting(confirmReminder.scheduled_for_utc) : "—"}</div>
            </div>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}

export function DashboardSchedulerCard({
  api,
  onError,
  isAdmin,
}: {
  api: ReturnType<typeof createApiClient>;
  onError: (err: unknown) => void;
  isAdmin: boolean;
}) {
  const { t } = useI18n();
  const [status, setStatus] = useState<SchedulerStatus | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.request<SchedulerStatus>("/api/scheduler");
      setStatus(data);
    } catch (err) {
      onError(err);
    } finally {
      setLoading(false);
    }
  }, [api, onError]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = useCallback(async () => {
    setLoading(true);
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    const shouldPause = Boolean(status?.running);
    try {
      const data = await api.request<SchedulerStatus>(shouldPause ? "/api/scheduler/pause" : "/api/scheduler/resume", { method: "POST" });
      await minDelay;
      setStatus(data);
    } catch (err) {
      await minDelay;
      onError(err);
    } finally {
      setLoading(false);
    }
  }, [api, onError, status?.running]);

  return (
    <div>
      <div className="ui-row ui-wrap items-start justify-between ui-gap-3">
        <div>
          <div className="ui-row items-center ui-gap-2">
            <span className={cx("ui-status-dot", status?.running ? "ui-status-dot-green ui-status-dot-pulse" : "ui-status-dot-red")} aria-hidden="true" />
            <div className="ui-title-3">{t("scheduler_service_title")}</div>
          </div>
          <div className="ui-text-sm ui-space-top-1 text-[color:var(--muted)]">
            {status ? (status.running ? t("scheduler_status_active") : t("scheduler_status_inactive")) : t("scheduler_status_loading")}
          </div>
        </div>
        {isAdmin ? (
          <div className="ui-row items-center ui-gap-2">
            <button
              type="button"
              className={cx(
                "ui-icon-plain ui-pause-resume",
                status?.running ? "ui-icon-plain-warning" : "ui-icon-plain-blue",
                loading ? "opacity-60" : "",
              )}
              onClick={toggle}
              disabled={loading || !status?.enabled}
              aria-label={status?.running ? t("scheduler_pause_aria") : t("scheduler_resume_aria")}
              data-tooltip={status?.running ? t("scheduler_pause_tooltip") : t("scheduler_resume_tooltip")}
              data-tooltip-color={status?.running ? "yellow" : "blue"}
              data-tooltip-position="bottom"
            >
              {loading ? <Spinner /> : status?.running ? <IconPause /> : <IconPlay />}
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

