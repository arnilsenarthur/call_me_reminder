"use client";

import {
  useCallback,
  useEffect,
  useRef,
  type ButtonHTMLAttributes,
  type HTMLAttributes,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";

import { ApiError } from "@/lib/api";
import { useI18n, type TranslationKey } from "@/languages/i18n";

import { IconAlertCircle, IconAlertTriangle, IconCheckCircle } from "./icons";

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

export type ModalState = "closed" | "open" | "closing";

export function useCloseAfterDelay(state: ModalState, onDone: () => void, delayMs = 170) {
  useEffect(() => {
    if (state !== "closing") return;
    const t = window.setTimeout(() => onDone(), delayMs);
    return () => window.clearTimeout(t);
  }, [delayMs, onDone, state]);
}

export function ModalShell({
  title,
  subtitle,
  state,
  onClose,
  children,
  footer,
  wrapFooter = true,
  enableArrowKeyFocus = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  state: "open" | "closing";
  onClose: () => void;
  children?: ReactNode;
  footer?: ReactNode;
  wrapFooter?: boolean;
  enableArrowKeyFocus?: boolean;
}) {
  const modalRef = useRef<HTMLDivElement | null>(null);

  const onKeyDownCapture = useCallback(
    (e: ReactKeyboardEvent<HTMLDivElement>) => {
      if (!enableArrowKeyFocus) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const target = e.target;
      if (!(target instanceof HTMLElement)) return;
      const modal = modalRef.current;
      if (!modal) return;
      if (!modal.contains(target)) return;

      if (target.closest(".ui.input.dropdown.active, .ui.input.datepicker.active, .ui.input.timepicker.active, .ui.input.datetimepicker.active")) {
        return;
      }

      if (target instanceof HTMLTextAreaElement) return;
      if (target.isContentEditable || target.closest('[contenteditable="true"]')) return;

      const candidates = Array.from(
        modal.querySelectorAll<HTMLElement>(
          'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((el) => {
        if (el.hasAttribute("disabled")) return false;
        if (el.getAttribute("aria-hidden") === "true") return false;
        if (el.closest('[aria-hidden="true"]')) return false;
        if (el.getClientRects().length === 0) return false;
        return true;
      });

      if (candidates.length === 0) return;

      const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      let index = active ? candidates.findIndex((el) => el === active || el.contains(active)) : -1;
      if (index === -1) index = e.key === "ArrowDown" ? -1 : candidates.length;

      const nextIndex =
        e.key === "ArrowDown" ? Math.min(candidates.length - 1, index + 1) : Math.max(0, index - 1);
      const next = candidates[nextIndex];
      if (!next) return;

      e.preventDefault();
      e.stopPropagation();
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: "nearest" });
    },
    [enableArrowKeyFocus],
  );

  return (
    <div
      className="ui-modal-backdrop"
      data-state={state}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        onClose();
      }}
      role="presentation"
    >
      <div
        className="ui-modal ui-modal-shell ui-card ui-card-strong"
        ref={modalRef}
        data-state={state}
        onClick={(e) => e.stopPropagation()}
        onKeyDownCapture={onKeyDownCapture}
        role="dialog"
        aria-modal="true"
      >
        <div className="ui-modal-header">
          <div className="ui-min-width-0">
            <div className="ui-title-3">{title}</div>
            {subtitle ? <div className="ui-text-sm">{subtitle}</div> : null}
          </div>
        </div>

        {children ? (
          <>
            <div className="ui-modal-divider" />
            <div className="ui-modal-body ui-stack ui-gap-4">{children}</div>
          </>
        ) : null}

        {footer ? (
          <>
            <div className="ui-modal-divider" />
            {wrapFooter ? <div className="ui-stack ui-gap-2">{footer}</div> : footer}
          </>
        ) : null}
      </div>
    </div>
  );
}

export function PrimaryButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx("ui-button ui-button-primary", props.disabled ? "opacity-60" : "", props.className)}
    />
  );
}

export function SecondaryButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx("ui-button ui-button-secondary", props.disabled ? "opacity-60" : "", props.className)}
    />
  );
}

export function SuccessButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx("ui-button ui-button-success", props.disabled ? "opacity-60" : "", props.className)}
    />
  );
}

export function WarningButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx("ui-button ui-button-warning", props.disabled ? "opacity-60" : "", props.className)}
    />
  );
}

export function DangerButton(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx("ui-button ui-button-danger", props.disabled ? "opacity-60" : "", props.className)}
    />
  );
}

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={cx("ui-button", props.disabled ? "opacity-60" : "", props.className)} />;
}

export function AppLogo({ size = 64, className }: { size?: number; className?: string }) {
  const { t } = useI18n();
  const markers = Array.from({ length: 12 }, (_, i) => i);
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      role="img"
      aria-label={t("app_name")}
      fill="none"
    >
      <g stroke="currentColor" strokeWidth="2.8" strokeLinecap="round">
        {markers.map((i) => (
          <line
            key={i}
            x1="32"
            y1="6"
            x2="32"
            y2={i % 3 === 0 ? "12" : "10.5"}
            opacity={i % 3 === 0 ? 0.8 : 0.55}
            transform={`rotate(${i * 30} 32 32)`}
          />
        ))}
      </g>
      <g transform="translate(32 32) scale(1.12) translate(-12 -12)">
        <path
          d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.08 4.18 2 2 0 0 1 4.06 2h3a2 2 0 0 1 2 1.72c.12.86.3 1.7.54 2.51a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.57-1.06a2 2 0 0 1 2.11-.45c.81.24 1.65.42 2.51.54A2 2 0 0 1 22 16.92Z"
          stroke="currentColor"
          strokeWidth="2.6"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </g>
    </svg>
  );
}

export function Spinner({ size = 18, className }: { size?: number; className?: string }) {
  const { t } = useI18n();
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={cx("ui-spinner", className)}
      role="img"
      aria-label={t("common_loading")}
    >
      <path
        d="M12 2a10 10 0 1 0 10 10"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.9"
      />
    </svg>
  );
}

export function Message({
  title,
  text,
  icon,
  iconPosition,
  variant,
  onClear,
  role,
  className,
}: {
  title?: string;
  text: string;
  icon?: ReactNode;
  iconPosition?: "left" | "right";
  variant?: "primary" | "secondary" | "success" | "warning" | "danger";
  onClear?: () => void;
  role?: HTMLAttributes<HTMLDivElement>["role"];
  className?: string;
}) {
  const { t } = useI18n();
  const resolvedVariant = variant ?? "primary";
  const resolvedIcon = icon === undefined ? <MessageVariantIcon variant={resolvedVariant} /> : icon;
  const resolvedIconPosition = onClear && iconPosition === "right" ? "left" : (iconPosition ?? "left");
  return (
    <div className={cx("ui message", resolvedVariant, className)} role={role}>
      {resolvedIcon ? (
        <i className={resolvedIconPosition === "right" ? "right" : ""} aria-hidden="true">
          {resolvedIcon}
        </i>
      ) : null}
      {onClear ? (
        <button type="button" className="ui-message-close" onClick={onClear} aria-label={t("common_dismiss")}>
          ×
        </button>
      ) : null}
      {title ? <div className="title">{title}</div> : null}
      <div className="text">{text}</div>
    </div>
  );
}

export function ErrorBanner({
  error,
  onClear,
  className,
}: {
  error: unknown;
  onClear: () => void;
  className?: string;
}) {
  const { t } = useI18n();
  if (!error) return null;
  const msg = formatUiError(error, t);
  return <Message variant="danger" text={msg} onClear={onClear} role="alert" className={className} />;
}

function MessageVariantIcon({ variant }: { variant: "primary" | "secondary" | "success" | "warning" | "danger" }) {
  if (variant === "success") return <IconCheckCircle />;
  if (variant === "warning") return <IconAlertTriangle />;
  if (variant === "danger") return <IconAlertCircle />;
  return <IconInfoCircle />;
}

function IconInfoCircle() {
  return (
    <svg viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
      <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z" stroke="currentColor" strokeWidth="2" />
      <path d="M12 10.5v6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M12 7.5h.01" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

type TranslateFn = ReturnType<typeof useI18n>["t"];

function formatUiError(err: unknown, t: TranslateFn): string {
  if (err instanceof ApiError) {
    if (Array.isArray(err.fields) && err.fields.length > 0) {
      const fieldParts = err.fields.map((fe) => formatUiFieldError(fe.field, fe.problem, t));
      const base = translateUiErrorCode(err.code, err.data, t);
      const joined = fieldParts.filter(Boolean).join(" ");
      return joined ? `${base} ${joined}` : base;
    }
    return translateUiErrorCode(err.code, err.data, t);
  }

  if (err instanceof Error) {
    return translateUiErrorCode(err.message, undefined, t);
  }

  return translateUiErrorCode(String(err), undefined, t);
}

function formatUiFieldError(field: string, problem: string, t: TranslateFn): string {
  const label = translateUiFieldName(field, t);
  if (problem === "missing") return t("field_error_missing", { label });
  if (problem === "too_short") return t("field_error_too_short", { label });
  if (problem === "too_long") return t("field_error_too_long", { label });
  if (problem === "pattern") return t("field_error_pattern", { label });
  return t("field_error_invalid", { label });
}

function translateUiFieldName(field: string, t: TranslateFn): string {
  const key = field.trim();
  const fieldKeyMap: Partial<Record<string, TranslationKey>> = {
    email: "field_email",
    password: "field_password",
    name: "field_name",
    phone_number: "field_phone_number",
    title: "field_title",
    message: "field_message",
    scheduled_for_utc: "field_scheduled_time",
    recurrence_interval_seconds: "field_interval",
    poll_seconds: "field_interval",
  };
  const direct = fieldKeyMap[key];
  if (direct) return t(direct);
  const pretty = key.replaceAll("_", " ").trim();
  if (!pretty) return key;
  return pretty.charAt(0).toUpperCase() + pretty.slice(1);
}

function translateUiErrorCode(codeRaw: string, data: unknown, t: TranslateFn): string {
  const code = String(codeRaw || "").trim() || "request_failed";

  const normalizedKey = code
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");

  const keyMap: Partial<Record<string, TranslationKey>> = {
    invalid_credentials: "error_invalid_credentials",
    email_already_registered: "error_email_already_registered",
    invalid_request: "error_invalid_request",
    request_failed: "error_request_failed",
    scheduled_for_utc_must_be_in_the_future: "error_scheduled_time_future",
    reminder_not_found: "error_reminder_not_found",
    scheduler_not_available: "error_scheduler_not_available",
    vapi_api_key_not_set: "error_vapi_api_key_not_set",
    vapi_assistant_id_not_set: "error_vapi_assistant_id_not_set",
    vapi_phone_number_id_not_set: "error_vapi_phone_number_id_not_set",
    vapi_credentials_check_failed: "error_vapi_credentials_check_failed",
    vapi_call_failed_httpstatuserror: "error_vapi_call_failed",
    at_least_one_field_is_required: "error_at_least_one_field_required",
    poll_seconds_must_be_a_number_1: "error_poll_seconds_number",
    no_changes_to_save: "no_changes_to_save",
  };

  const mappedKey = keyMap[normalizedKey] ?? keyMap[code];
  if (mappedKey) {
    const message = t(mappedKey);
    if (normalizedKey === "vapi_call_failed_httpstatuserror") {
      const payload = data && typeof data === "object" ? (data as { status_code?: unknown; detail?: unknown }) : null;
      const status = payload && typeof payload.status_code === "number" ? payload.status_code : null;
      const detail = payload && typeof payload.detail === "string" && payload.detail.trim() ? payload.detail.trim() : null;
      if (status && detail) return t("error_http_status_detail", { message, status, detail });
      if (status) return t("error_http_status", { message, status });
      if (detail) return t("error_http_detail", { message, detail });
    }
    return message;
  }

  if (/^http_\d{3}$/.test(normalizedKey)) {
    const n = normalizedKey.slice(5);
    return t("error_http_error", { code: n });
  }

  return code;
}
