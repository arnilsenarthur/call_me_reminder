"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ComponentProps,
  type HTMLAttributes,
  type HTMLInputTypeAttribute,
  type InputHTMLAttributes,
  type ReactNode,
} from "react";

import {
  AsYouType,
  getCountries,
  getCountryCallingCode,
  parsePhoneNumberFromString,
  type CountryCode,
} from "libphonenumber-js";
import { useRouter } from "next/navigation";

import { createApiClient } from "@/lib/api";
import { scheduleInitUiDropdowns } from "@/lib/library";
import { getToken, setToken } from "@/lib/storage";
import type { MeResponse, TokenResponse } from "@/lib/types";
import { useI18n } from "@/languages/i18n";

import { AppLogo, ErrorBanner, Spinner, cx } from "./core";
import { IconLock, IconMail, IconX } from "./icons";

export type FieldTone = "error" | "success" | "hint";

export function getValidationClassName(showValidation: boolean, issue: string | null | undefined) {
  if (!showValidation || !issue) return "";
  return "ui-invalid";
}

export function Field({
  label,
  children,
  message,
  tone,
}: {
  label: string;
  children: ReactNode;
  message?: string;
  tone?: FieldTone;
}) {
  return (
    <label className="block">
      <div className="ui-field-label">{label}</div>
      {children}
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
    </label>
  );
}

const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...props }, ref) => {
  return <input ref={ref} {...props} className={cx("ui-input", className)} />;
});
Input.displayName = "Input";

export function TextField({
  label,
  value,
  onValueChange,
  onBlur,
  placeholder,
  autoComplete,
  inputMode,
  type,
  icon,
  clearable,
  issue,
  showValidation,
  message,
  tone,
  ariaInvalid,
  disabled,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  autoComplete?: string;
  inputMode?: HTMLAttributes<HTMLInputElement>["inputMode"];
  type?: HTMLInputTypeAttribute;
  icon?: ReactNode;
  clearable?: boolean;
  issue?: string | null;
  showValidation?: boolean;
  message?: string;
  tone?: FieldTone;
  ariaInvalid?: boolean;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const show = Boolean(showValidation);
  const validationClassName = getValidationClassName(show, issue);
  const derivedMessage = message ?? (show ? issue ?? undefined : undefined);
  const derivedTone: FieldTone = tone ?? (issue ? "error" : "hint");
  const derivedAriaInvalid = ariaInvalid ?? (show && Boolean(issue));
  const inputRef = useRef<HTMLInputElement | null>(null);

  return (
    <Field label={label} message={derivedMessage} tone={derivedTone}>
      {icon || clearable ? (
        <div className={cx("ui-input-wrap", validationClassName, disabled ? "ui-disabled" : "")}>
          {icon ? icon : null}
          <input
            ref={inputRef}
            className="ui-input-inset"
            value={value}
            onChange={(e) => onValueChange(e.target.value)}
            onBlur={onBlur}
            placeholder={placeholder}
            autoComplete={autoComplete}
            inputMode={inputMode}
            type={type}
            aria-invalid={derivedAriaInvalid}
            disabled={disabled}
          />
          {clearable && value && !disabled ? (
            <button
              type="button"
              className="ui-clear-icon"
              aria-label={t("common_clear")}
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                onValueChange("");
                inputRef.current?.focus();
              }}
            >
              <IconX className="h-4 w-4" />
            </button>
          ) : null}
        </div>
      ) : (
        <Input
          value={value}
          onChange={(e) => onValueChange(e.target.value)}
          onBlur={onBlur}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          type={type}
          className={validationClassName}
          aria-invalid={derivedAriaInvalid}
          disabled={disabled}
        />
      )}
    </Field>
  );
}

function flagImageUrlFromCountryCode(countryCode: string) {
  const cc = countryCode.trim().toLowerCase();
  if (!/^[a-z]{2}$/.test(cc)) return "";
  return `https://flagcdn.com/20x15/${cc}.png`;
}

function getRegionDisplayName(countryCode: string, language: string) {
  try {
    if (typeof Intl === "undefined") return countryCode;
    const DisplayNames = (Intl as typeof Intl & { DisplayNames?: typeof Intl.DisplayNames }).DisplayNames;
    if (!DisplayNames) return countryCode;
    const dn = new DisplayNames([language], { type: "region" });
    return dn.of(countryCode) ?? countryCode;
  } catch {
    return countryCode;
  }
}

function normalizePhoneCandidate(value: string) {
  const digits = value.replace(/\D+/g, "");
  return digits ? `+${digits}` : "";
}

function countDigits(value: string) {
  let n = 0;
  for (let i = 0; i < value.length; i++) {
    const c = value.charCodeAt(i);
    if (c >= 48 && c <= 57) n++;
  }
  return n;
}

function caretPosForDigitIndex(formatted: string, digitIndex: number) {
  if (digitIndex <= 0) return 0;
  let seen = 0;
  for (let i = 0; i < formatted.length; i++) {
    const c = formatted.charCodeAt(i);
    if (c >= 48 && c <= 57) {
      seen++;
      if (seen >= digitIndex) return i + 1;
    }
  }
  return formatted.length;
}

let callingCodeToCountriesCache: Map<string, CountryCode[]> | null = null;

function getCallingCodeToCountries(): Map<string, CountryCode[]> {
  if (callingCodeToCountriesCache) return callingCodeToCountriesCache;
  const map = new Map<string, CountryCode[]>();
  for (const cc of getCountries()) {
    const dial = getCountryCallingCode(cc);
    const prev = map.get(dial);
    if (prev) prev.push(cc);
    else map.set(dial, [cc]);
  }
  callingCodeToCountriesCache = map;
  return map;
}

function splitE164ish(value: string): { callingCode: string; nationalDigits: string } | null {
  const normalized = normalizePhoneCandidate(value);
  if (!normalized.startsWith("+")) return null;
  const digits = normalized.slice(1);
  if (!digits) return null;
  const map = getCallingCodeToCountries();
  let best: string | null = null;
  for (let len = 1; len <= 3 && len <= digits.length; len++) {
    const prefix = digits.slice(0, len);
    if (map.has(prefix)) best = prefix;
  }
  if (!best) return null;
  return { callingCode: best, nationalDigits: digits.slice(best.length) };
}

function pickCountryForCallingCode(callingCode: string, localeCountry: CountryCode): CountryCode | null {
  const map = getCallingCodeToCountries();
  const candidates = map.get(callingCode) ?? [];
  if (candidates.includes(localeCountry)) return localeCountry;
  if (callingCode === "1") return "US" as CountryCode;
  return candidates[0] ?? null;
}

function inferCountryFromCallingCodePrefix(value: string, localeCountry: CountryCode): CountryCode | null {
  const parts = splitE164ish(value);
  if (!parts) return null;
  return pickCountryForCallingCode(parts.callingCode, localeCountry);
}

function inferCountryFromPhone(value: string): CountryCode | null {
  const parsed = parsePhoneNumberFromString(value);
  if (!parsed) return null;
  return parsed.country ?? null;
}

function inferCountryFromLocale(): CountryCode | null {
  try {
    const lang = typeof navigator !== "undefined" ? navigator.language : "";
    const region = lang.split("-")[1]?.toUpperCase();
    if (region && /^[A-Z]{2}$/.test(region)) return region as CountryCode;
    return null;
  } catch {
    return null;
  }
}

export function PhoneField({
  label,
  value,
  onValueChange,
  onBlur,
  issue,
  showValidation,
  message,
  tone,
  ariaInvalid,
  disabled,
  countryLabel,
  className,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  issue?: string | null;
  showValidation?: boolean;
  message?: string;
  tone?: FieldTone;
  ariaInvalid?: boolean;
  disabled?: boolean;
  countryLabel?: string;
  inline?: boolean;
  className?: string;
}) {
  const { t } = useI18n();
  const language = typeof navigator !== "undefined" && navigator.language ? navigator.language : "en";
  const maxE164Digits = 15;
  const localeCountry = useMemo(() => inferCountryFromLocale() ?? ("US" as CountryCode), []);
  const inferredCountry = useMemo(() => {
    const v = value.trim();
    return inferCountryFromPhone(v) ?? inferCountryFromCallingCodePrefix(v, localeCountry);
  }, [localeCountry, value]);
  const [manualCountry, setManualCountry] = useState<CountryCode | null>(null);
  const country = manualCountry ?? inferredCountry ?? localeCountry;
  const skipNextValueSyncRef = useRef(false);
  const dropdownRootRef = useRef<HTMLDivElement | null>(null);
  const lastEditKeyRef = useRef<"Backspace" | "Delete" | null>(null);
  const prevNationalDigitsRef = useRef("");
  const prevFormattedRef = useRef("");

  const countryItems = useMemo(() => {
    const countries = getCountries();
    return countries.map((cc) => {
      const flagUrl = flagImageUrlFromCountryCode(cc);
      const name = getRegionDisplayName(cc, language);
      const dial = getCountryCallingCode(cc);
      return {
        value: cc,
        flagSrc: flagUrl || undefined,
        displayText: `+${dial}`,
        label: (
          <span>
            {flagUrl ? (
              <>
                <img
                  className="ui-flag-img ui-flag-img-option"
                  src={flagUrl}
                  alt={cc}
                  width={20}
                  height={15}
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                  }}
                />{" "}
              </>
            ) : null}
            {name} (+{dial})
          </span>
        ),
      };
    });
  }, [language]);

  useEffect(() => {
    const root = dropdownRootRef.current;
    if (!root) return;
    return scheduleInitUiDropdowns(root);
  }, []);

  const show = Boolean(showValidation);
  const validationClassName = getValidationClassName(show, issue);
  const derivedMessage = message ?? (show ? issue ?? undefined : undefined);
  const derivedTone: FieldTone = tone ?? (issue ? "error" : "hint");
  const derivedAriaInvalid = ariaInvalid ?? (show && Boolean(issue));

  const phoneInputRef = useRef<HTMLInputElement | null>(null);
  const resolvedCountryLabel = countryLabel ?? t("field_country_code");

  useEffect(() => {
    const input = phoneInputRef.current;
    if (!input) return;
    if (skipNextValueSyncRef.current) {
      skipNextValueSyncRef.current = false;
      return;
    }
    const v = value.trim();
    if (!v) {
      input.value = "";
      return;
    }
    const parsed = parsePhoneNumberFromString(v);
    if (parsed) {
      input.value = new AsYouType(country).input(parsed.nationalNumber);
      return;
    }
    const parts = splitE164ish(v);
    if (!parts) return;
    input.value = parts.nationalDigits ? new AsYouType(country).input(parts.nationalDigits) : "";
  }, [country, value]);

  const emitValue = useCallback(
    (next: string) => {
      skipNextValueSyncRef.current = true;
      onValueChange(next);
    },
    [onValueChange],
  );

  const onCountryValueChange = useCallback(
    (nextRaw: string) => {
      if (disabled) return;
      const next = nextRaw.trim().toUpperCase() as CountryCode;
      if (!/^[A-Z]{2}$/.test(next)) return;
      setManualCountry(next);
      const dial = getCountryCallingCode(next);
      const maxNationalDigits = Math.max(0, maxE164Digits - dial.length);
      const input = phoneInputRef.current;
      const rawNational = input?.value ?? "";
      const parsed = rawNational.trim() ? parsePhoneNumberFromString(rawNational, next) : null;
      const nationalDigits = rawNational.replace(/\D+/g, "").slice(0, maxNationalDigits);
      if (input) {
        const toFormat = parsed?.nationalNumber ?? nationalDigits;
        input.value = toFormat ? new AsYouType(next).input(toFormat) : "";
      }
      const nextValue = parsed?.number ? parsed.number : nationalDigits ? `+${dial}${nationalDigits}` : "";
      emitValue(nextValue);
    },
    [disabled, emitValue, maxE164Digits],
  );

  const onPhoneInputChange = useCallback(
    (raw: string) => {
      if (disabled) return;
      const input = phoneInputRef.current;
      const trimmed = raw.trim();
      if (!trimmed) {
        if (input) input.value = "";
        prevNationalDigitsRef.current = "";
        prevFormattedRef.current = "";
        emitValue("");
        return;
      }
      if (trimmed.startsWith("+")) {
        const normalizedCandidate = normalizePhoneCandidate(trimmed);
        const normalizedDigits = normalizedCandidate.slice(1).slice(0, maxE164Digits);
        const normalized = normalizedDigits ? `+${normalizedDigits}` : "";
        const inferred = normalized ? inferCountryFromCallingCodePrefix(normalized, localeCountry) : null;
        const parts = normalized ? splitE164ish(normalized) : null;
        const nextCountry = inferred ?? country;
        if (inferred) setManualCountry(inferred);
        if (input) {
          const callingCodeLen = parts?.callingCode.length ?? getCountryCallingCode(nextCountry).length;
          const maxNationalDigits = Math.max(0, maxE164Digits - callingCodeLen);
          const nationalDigits = (parts?.nationalDigits ?? "").slice(0, maxNationalDigits);
          const formatted = nationalDigits ? new AsYouType(nextCountry).input(nationalDigits) : "";
          input.value = formatted;
          prevNationalDigitsRef.current = nationalDigits;
          prevFormattedRef.current = formatted;
        }
        emitValue(normalized);
        return;
      }
      const rawDigits = raw.replace(/\D+/g, "");
      if (!rawDigits) {
        if (input) input.value = "";
        prevNationalDigitsRef.current = "";
        prevFormattedRef.current = "";
        emitValue("");
        return;
      }
      const selStart = input ? input.selectionStart ?? raw.length : raw.length;
      let digitsBeforeCaret = countDigits(raw.slice(0, selStart));

      let digits = rawDigits;
      const prevDigits = prevNationalDigitsRef.current;
      const prevFormatted = prevFormattedRef.current;
      if (
        input &&
        lastEditKeyRef.current &&
        digits === prevDigits &&
        raw.length < prevFormatted.length &&
        digits.length > 0
      ) {
        if (lastEditKeyRef.current === "Backspace") {
          const idx = Math.max(0, Math.min(digitsBeforeCaret - 1, digits.length - 1));
          digits = digits.slice(0, idx) + digits.slice(idx + 1);
          digitsBeforeCaret = Math.max(0, digitsBeforeCaret - 1);
        } else if (lastEditKeyRef.current === "Delete") {
          const idx = Math.max(0, Math.min(digitsBeforeCaret, digits.length - 1));
          digits = digits.slice(0, idx) + digits.slice(idx + 1);
        }
      }
      lastEditKeyRef.current = null;

      const dial = getCountryCallingCode(country);
      const maxNationalDigits = Math.max(0, maxE164Digits - dial.length);
      if (digits.length > maxNationalDigits) {
        digits = digits.slice(0, maxNationalDigits);
        digitsBeforeCaret = Math.min(digitsBeforeCaret, digits.length);
      }
      const formatted = new AsYouType(country).input(digits);
      if (input) {
        input.value = formatted;
        const nextCaret = caretPosForDigitIndex(formatted, digitsBeforeCaret);
        input.setSelectionRange(nextCaret, nextCaret);
      }
      prevNationalDigitsRef.current = digits;
      prevFormattedRef.current = formatted;
      emitValue(`+${dial}${digits}`);
    },
    [country, disabled, emitValue, localeCountry, maxE164Digits],
  );

  const content = (
    <>
      <Field label={resolvedCountryLabel}>
        <div ref={dropdownRootRef}>
          <UiDropdown
            value={country}
            onValueChange={onCountryValueChange}
            placeholder={t("common_select_country_placeholder")}
            clearable={false}
            items={countryItems}
            className={cx("searchable", disabled ? "ui-disabled pointer-events-none opacity-60" : "")}
          />
        </div>
      </Field>
      <Field label={label} message={derivedMessage} tone={derivedTone}>
        <Input
          ref={phoneInputRef}
          defaultValue=""
          onChange={(e) => onPhoneInputChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Backspace" || e.key === "Delete") {
              lastEditKeyRef.current = e.key;
            } else {
              lastEditKeyRef.current = null;
            }
          }}
          onBlur={onBlur}
          placeholder={t("field_phone_number")}
          inputMode="tel"
          className={validationClassName}
          aria-invalid={derivedAriaInvalid}
          disabled={disabled}
        />
      </Field>
    </>
  );
  return <div className={cx("grid grid-cols-2 ui-gap-4", className)}>{content}</div>;
}

export type PickerKind = "date" | "time" | "datetime";

export function PickerInput({
  kind,
  value,
  onValueChange,
  step,
  min,
  onBlur,
  clearable = true,
  ariaInvalid,
  validationClassName,
  disabled,
  tabIndex,
}: {
  kind: PickerKind;
  value: string;
  onValueChange: (value: string) => void;
  step?: string | number;
  min?: string;
  onBlur?: () => void;
  clearable?: boolean;
  ariaInvalid?: boolean;
  validationClassName?: string;
  disabled?: boolean;
  tabIndex?: number;
}) {
  const pickerClass = kind === "date" ? "datepicker" : kind === "time" ? "timepicker" : "datetimepicker";
  const inputType = kind === "date" ? "date" : kind === "time" ? "time" : "datetime-local";

  return (
    <div
      className={cx(
        "ui input",
        pickerClass,
        disabled ? "" : "auto-init",
        clearable && !disabled ? "clearable" : "",
        validationClassName,
        disabled ? "ui-disabled" : "",
      )}
      tabIndex={tabIndex ?? (disabled ? -1 : 0)}
    >
      <input
        className="ui-input-inset"
        type={inputType}
        value={value}
        onChange={(e) => onValueChange(e.target.value)}
        step={step}
        min={min}
        onBlur={onBlur}
        aria-invalid={ariaInvalid}
        disabled={disabled}
        tabIndex={-1}
        style={{ pointerEvents: "none" }}
      />
    </div>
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
  tone?: FieldTone;
  clearable?: boolean;
  ariaInvalid?: boolean;
  disabled?: boolean;
}) {
  const show = Boolean(showValidation);
  const validationClassName = getValidationClassName(show, issue);
  const derivedMessage = message ?? (show ? issue ?? undefined : undefined);
  const derivedTone: FieldTone = tone ?? (issue ? "error" : "hint");
  const derivedAriaInvalid = ariaInvalid ?? (show && Boolean(issue));

  return (
    <Field label={label} message={derivedMessage} tone={derivedTone}>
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
    </Field>
  );
}

export function DateTimeField(props: Omit<ComponentProps<typeof PickerField>, "kind">) {
  return <PickerField kind="datetime" {...props} />;
}

function UiDropdown({
  value,
  onValueChange,
  placeholder,
  clearable,
  items,
  className,
}: {
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  clearable?: boolean;
  items: Array<{ value: string; label: ReactNode; flagSrc?: string; displayText?: string }>;
  className?: string;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const menuId = `ui-dd-${useId()}`;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onChange = () => {
      const input = el.querySelector('input[type="text"]') as HTMLInputElement | null;
      onValueChange(input?.value ?? "");
    };
    el.addEventListener("change", onChange);
    return () => {
      el.removeEventListener("change", onChange);
    };
  }, [onValueChange]);

  return (
    <div
      ref={ref}
      className={cx("ui input dropdown auto-init", clearable ? "clearable" : "", className)}
      role="combobox"
      aria-expanded={false}
      aria-controls={menuId}
      tabIndex={0}
    >
      <input type="text" placeholder={placeholder} defaultValue={value} />
      <div className="content" />
      <div className="menu" id={menuId}>
        {items.map((item) => (
          <div
            key={item.value}
            className="item"
            data-value={item.value}
            data-flag-src={item.flagSrc}
            data-display-text={item.displayText}
          >
            {item.label}
          </div>
        ))}
      </div>
    </div>
  );
}

export function DropdownField({
  label,
  value,
  onValueChange,
  placeholder,
  clearable,
  items,
  className,
}: ComponentProps<typeof UiDropdown> & { label: string }) {
  useEffect(() => {
    return scheduleInitUiDropdowns();
  }, []);

  return (
    <Field label={label}>
      <UiDropdown
        value={value}
        onValueChange={onValueChange}
        placeholder={placeholder}
        clearable={clearable}
        items={items}
        className={className}
      />
    </Field>
  );
}

export function NumericField({
  label,
  value,
  onValueChange,
  onBlur,
  placeholder,
  issue,
  showValidation,
  message,
  tone,
  ariaInvalid,
  disabled,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  issue?: string | null;
  showValidation?: boolean;
  message?: string;
  tone?: FieldTone;
  ariaInvalid?: boolean;
  disabled?: boolean;
}) {
  return (
    <TextField
      label={label}
      value={value}
      onValueChange={onValueChange}
      onBlur={onBlur}
      placeholder={placeholder}
      issue={issue}
      showValidation={showValidation}
      message={message}
      tone={tone}
      ariaInvalid={ariaInvalid}
      disabled={disabled}
      inputMode="numeric"
    />
  );
}

export function Button(props: ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      {...props}
      className={cx(
        "ui-button",
        props.disabled ? "opacity-60" : "",
        props.className,
      )}
    />
  );
}

export function AuthScreen({
  initialMode,
  initialEmail,
  initialPassword,
}: {
  initialMode: "signin" | "register";
  initialEmail: string;
  initialPassword: string;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [mode, setMode] = useState<"signin" | "register">(initialMode);
  const [pendingRoute, setPendingRoute] = useState<"/login" | "/register" | null>(null);
  const [email, setEmail] = useState(() => initialEmail);
  const [password, setPassword] = useState(() => initialPassword);
  const [name, setName] = useState("");
  const [loading, setLoading] = useState(false);
  const [attempted, setAttempted] = useState({ signin: false, register: false });
  const [touched, setTouched] = useState({ name: false, email: false, password: false });
  const [error, setError] = useState<unknown>(null);

  const api = useMemo(() => createApiClient({ getToken: () => null }), []);

  useEffect(() => {
    if (getToken()) router.replace("/");
  }, [router]);

  useEffect(() => {
    if (!pendingRoute) return;
    const t = window.setTimeout(() => {
      router.push(pendingRoute);
      setPendingRoute(null);
    }, 260);
    return () => window.clearTimeout(t);
  }, [pendingRoute, router]);

  const navigateWithSwipe = useCallback((next: "signin" | "register") => {
    setError(null);
    setMode(next);
    setPendingRoute(next === "signin" ? "/login" : "/register");
  }, []);

  const login = useCallback(async () => {
    setAttempted((prev) => ({ ...prev, signin: true }));
    const emailIssue = getEmailIssue(email, t);
    const passwordIssue = getRequiredIssue(password, t("field_password"), t);
    if (emailIssue || passwordIssue) return;
    setLoading(true);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      const data = await api.request<TokenResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(data.access_token);
      router.replace("/");
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [api, email, password, router, t]);

  const register = useCallback(async () => {
    setAttempted((prev) => ({ ...prev, register: true }));
    const nameIssue = getRequiredIssue(name, t("field_name"), t);
    const emailIssue = getEmailIssue(email, t);
    const passwordIssue = getRequiredIssue(password, t("field_password"), t);
    if (nameIssue || emailIssue || passwordIssue) return;
    setLoading(true);
    await new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      await api.request<MeResponse>("/api/auth/register", {
        method: "POST",
        body: JSON.stringify({ email, name, password }),
      });
      const token = await api.request<TokenResponse>("/api/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(token.access_token);
      router.replace("/");
    } catch (err) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [api, email, name, password, router, t]);

  const nameIssue = getRequiredIssue(name, t("field_name"), t);
  const emailIssue = getEmailIssue(email, t);
  const passwordIssue = getRequiredIssue(password, t("field_password"), t);
  const showNameIssue = attempted.register || touched.name;
  const showEmailIssue = (mode === "signin" ? attempted.signin : attempted.register) || touched.email;
  const showPasswordIssue = (mode === "signin" ? attempted.signin : attempted.register) || touched.password;

  return (
    <div className="ui-auth-shell">
      <div className="ui-auth-card">
        <header className="ui-auth-header">
          <div className="ui-brand-mark">
            <AppLogo size={54} className="ui-brand-logo" />
          </div>
          <div className="ui-title-1">{t("app_name")}</div>
          <div className="ui-text-sm ui-auth-subtitle">{mode === "signin" ? t("auth_signin_subtitle") : t("auth_register_subtitle")}</div>
        </header>

        <div className="ui-swipe" data-mode={mode}>
          <div className="ui-swipe-track">
            <div className="ui-swipe-panel panel-signin">
              <div className="ui-stack ui-gap-4">
                <TextField
                  label={t("field_email")}
                  value={email}
                  onValueChange={setEmail}
                  onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                  autoComplete="username"
                  placeholder={t("auth_email_placeholder")}
                  icon={<IconMail />}
                  issue={emailIssue}
                  showValidation={showEmailIssue}
                />
                <TextField
                  label={t("field_password")}
                  value={password}
                  onValueChange={setPassword}
                  onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                  autoComplete="current-password"
                  type="password"
                  icon={<IconLock />}
                  issue={passwordIssue}
                  showValidation={showPasswordIssue}
                />
                <button
                  type="button"
                  onClick={login}
                  disabled={loading}
                  className={cx("ui-button ui-button-primary w-full", loading ? "opacity-60" : "")}
                >
                  {loading ? (
                    <>
                      <Spinner className="text-white" />
                      {t("auth_signing_in")}
                    </>
                  ) : (
                    t("auth_sign_in")
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => navigateWithSwipe("register")}
                  disabled={loading}
                  className={cx("ui-button ui-button-secondary w-full", loading ? "opacity-60" : "")}
                >
                  {t("auth_create_account")}
                </button>
                <ErrorBanner error={error} onClear={() => setError(null)} />
              </div>
            </div>

            <div className="ui-swipe-panel panel-register">
              <div className="ui-stack ui-gap-4">
                <TextField
                  label={t("field_name")}
                  value={name}
                  onValueChange={setName}
                  onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
                  placeholder={t("auth_name_placeholder")}
                  issue={nameIssue}
                  showValidation={showNameIssue}
                />
                <TextField
                  label={t("field_email")}
                  value={email}
                  onValueChange={setEmail}
                  onBlur={() => setTouched((prev) => ({ ...prev, email: true }))}
                  autoComplete="username"
                  placeholder={t("auth_email_placeholder")}
                  icon={<IconMail />}
                  issue={emailIssue}
                  showValidation={showEmailIssue}
                />
                <TextField
                  label={t("field_password")}
                  value={password}
                  onValueChange={setPassword}
                  onBlur={() => setTouched((prev) => ({ ...prev, password: true }))}
                  autoComplete="new-password"
                  type="password"
                  icon={<IconLock />}
                  issue={passwordIssue}
                  showValidation={showPasswordIssue}
                />
                <button
                  type="button"
                  onClick={register}
                  disabled={loading}
                  className={cx("ui-button ui-button-primary w-full", loading ? "opacity-60" : "")}
                >
                  {loading ? (
                    <>
                      <Spinner className="text-white" />
                      {t("auth_creating_account")}
                    </>
                  ) : (
                    t("auth_register")
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => navigateWithSwipe("signin")}
                  disabled={loading}
                  className={cx("ui-button ui-button-secondary w-full", loading ? "opacity-60" : "")}
                >
                  {t("auth_back_to_signin")}
                </button>
                <ErrorBanner error={error} onClear={() => setError(null)} />
              </div>
            </div>
          </div>
        </div>

        <div className="ui-space-top-6 text-center text-creator text-xs text-[color:var(--muted)]">{t("auth_made_by")}</div>
      </div>
    </div>
  );
}

type TranslateFn = ReturnType<typeof useI18n>["t"];

function getRequiredIssue(value: string, label: string, t: TranslateFn): string | null {
  if (!value.trim()) return t("validation_required", { label });
  return null;
}

function getEmailIssue(value: string, t: TranslateFn): string | null {
  if (!value.trim()) return t("validation_email_required");
  if (!/^\S+@\S+\.\S+$/.test(value.trim())) return t("validation_email_invalid");
  return null;
}

