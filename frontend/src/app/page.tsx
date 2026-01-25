"use client";

/* Main dashboard route: auth gating, profile modal, scheduler status, and reminders UI. */

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { createApiClient } from "@/lib/api";
import { getToken, setToken } from "@/lib/storage";
import { initUiDropdowns, initUiPickers, lockBodyScroll } from "@/lib/library";
import type { MeResponse } from "@/lib/types";
import { useI18n, type LanguageCode } from "@/languages/i18n";
import {
  cx,
  DashboardRemindersCard,
  DashboardSchedulerCard,
  DangerButton,
  DropdownField,
  SecondaryButton,
  ErrorBanner,
  IconLogout,
  IconUser,
  PhoneField,
  Spinner,
  TextField,
  useCloseAfterDelay,
  type ModalState,
  ModalShell,
} from "@/app/ui";

/* Snapshot getter for useSyncExternalStore so React can subscribe to token changes. */
function getTokenSnapshot(): string | null {
  return getToken();
}

/* Subscribe to both the local 'cmr_token' event and the cross-tab 'storage' event. */
function subscribeCmr(onStoreChange: () => void) {
  if (typeof window === "undefined") return () => {};

  const handler = () => onStoreChange();
  window.addEventListener("storage", handler);
  window.addEventListener("cmr_token", handler);

  return () => {
    window.removeEventListener("storage", handler);
    window.removeEventListener("cmr_token", handler);
  };
}

export default function Home() {
  const router = useRouter();
  const { language, languageOptions, setLanguage, t } = useI18n();
  const token = useSyncExternalStore<string | null>(subscribeCmr, getTokenSnapshot, () => null);
  const [error, setError] = useState<unknown>(null);
  const [me, setMe] = useState<MeResponse | null>(null);
  const [profileModal, setProfileModal] = useState<ModalState>("closed");
  const [logoutModal, setLogoutModal] = useState<ModalState>("closed");
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [profileError, setProfileError] = useState<unknown>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [profilePhone, setProfilePhone] = useState("");
  const [profileUtcSetting, setProfileUtcSetting] = useState<"auto" | "utc">("auto");
  const [profileLanguage, setProfileLanguage] = useState<LanguageCode>("en_us");
  const [profileAttempted, setProfileAttempted] = useState(false);
  const [profileTouched, setProfileTouched] = useState({ name: false, phone: false });

  const api = useMemo(() => createApiClient({ getToken: () => token }), [token]);
  const deviceTimeZone = useMemo(() => {
    try {
      const tz = typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : "";
      if (tz && typeof tz === "string") return tz;
    } catch {}
    return "device timezone";
  }, []);

  useEffect(() => {
    /* These widgets are initialized imperatively from DOM markup. */
    initUiDropdowns();
    initUiPickers();
  }, [token]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    void (async () => {
      try {
        const data = await api.request<MeResponse>("/api/auth/me");
        if (!cancelled) setMe(data);
      } catch (err) {
        if (!cancelled) setError(err);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [api, token]);

  useEffect(() => {
    if (!me) return;
    const next: LanguageCode = me.language === "pt_br" || me.language === "es_es" ? me.language : "en_us";
    if (next !== language) setLanguage(next);
  }, [language, me, setLanguage]);

  const logout = useCallback(() => {
    setToken(null);
  }, []);

  const openLogout = useCallback(() => {
    setLogoutLoading(false);
    setLogoutModal("open");
  }, []);

  const closeLogout = useCallback(() => {
    setLogoutModal((prev) => (prev === "open" ? "closing" : prev));
  }, []);

  const finishCloseLogout = useCallback(() => {
    setLogoutModal("closed");
  }, []);

  const confirmLogout = useCallback(async () => {
    if (logoutLoading) return;
    setLogoutLoading(true);
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      await minDelay;
      logout();
    } finally {
      setLogoutLoading(false);
    }
  }, [logout, logoutLoading]);

  const openProfile = useCallback(() => {
    setProfileError(null);
    setProfileAttempted(false);
    setProfileTouched({ name: false, phone: false });
    setProfileName(me?.name ?? "");
    setProfilePhone(me?.phone_number ?? "");
    setProfileUtcSetting(me?.utc_setting === "utc" ? "utc" : "auto");
    setProfileLanguage(me?.language === "pt_br" || me?.language === "es_es" ? me.language : "en_us");
    setProfileModal("open");
  }, [me]);

  const closeProfile = useCallback(() => {
    setProfileModal((prev) => (prev === "open" ? "closing" : prev));
  }, []);

  const finishCloseProfile = useCallback(() => {
    setProfileModal("closed");
  }, []);

  useCloseAfterDelay(logoutModal, finishCloseLogout);
  useCloseAfterDelay(profileModal, finishCloseProfile);

  useEffect(() => {
    if (logoutModal === "closed" && profileModal === "closed") return;
    return lockBodyScroll();
  }, [logoutModal, profileModal]);

  useEffect(() => {
    if (logoutModal === "closed" && profileModal === "closed") return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.preventDefault();
      if (logoutModal !== "closed") closeLogout();
      if (profileModal !== "closed") closeProfile();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [closeLogout, closeProfile, logoutModal, profileModal]);

  const profileNameIssue = useMemo(() => {
    if (!profileName) return null;
    if (!profileName.trim()) return t("validation_name_blank");
    return null;
  }, [profileName, t]);

  const profilePhoneIssue = useMemo(() => {
    const v = profilePhone.trim();
    if (!v) return null;
    if (!/^\+\d{10,15}$/.test(v)) return t("validation_phone_e164");
    return null;
  }, [profilePhone, t]);

  const showProfileNameIssue = profileAttempted || profileTouched.name;
  const showProfilePhoneIssue = profileAttempted || profileTouched.phone;

  const saveProfile = useCallback(async () => {
    if (profileSaving) return;
    setProfileAttempted(true);
    if (profileNameIssue || profilePhoneIssue) return;

    const payload: Record<string, string> = {};
    const nextName = profileName.trim();
    const nextPhone = profilePhone.trim();
    const currentName = (me?.name ?? "").trim();
    const currentPhone = (me?.phone_number ?? "").trim();
    const currentUtcSetting = me?.utc_setting === "utc" ? "utc" : "auto";
    const currentLanguage: LanguageCode = me?.language === "pt_br" || me?.language === "es_es" ? me.language : "en_us";

    if (nextName && nextName !== currentName) payload.name = nextName;
    if (nextPhone && nextPhone !== currentPhone) payload.phone_number = nextPhone;
    if (profileUtcSetting !== currentUtcSetting) payload.utc_setting = profileUtcSetting;
    if (profileLanguage !== currentLanguage) payload.language = profileLanguage;

    if (Object.keys(payload).length === 0) {
      setProfileError(new Error(t("no_changes_to_save")));
      return;
    }

    setProfileSaving(true);
    setProfileError(null);
    const minDelay = new Promise<void>((resolve) => window.setTimeout(resolve, 500));
    try {
      const data = await api.request<MeResponse>("/api/auth/me", { method: "PUT", body: JSON.stringify(payload) });
      await minDelay;
      setMe(data);
      if (data.language === "en_us" || data.language === "pt_br" || data.language === "es_es") setLanguage(data.language);
      setProfileModal("closing");
    } catch (err) {
      await minDelay;
      setProfileError(err);
    } finally {
      setProfileSaving(false);
    }
  }, [api, me, profileLanguage, profileName, profileNameIssue, profilePhone, profilePhoneIssue, profileSaving, profileUtcSetting, setLanguage, t]);

  useEffect(() => {
    if (!token) router.replace("/login");
  }, [router, token]);

  if (!token) {
    return null;
  }

  const displayName = me?.name?.trim() ? me.name.trim() : me?.email ?? t("common_there");
  const isAdmin = me?.user_type === "admin";

  return (
    <div className="px-4 py-8 sm:px-6">
      <div className="ui-container">
        <ErrorBanner error={error} onClear={() => setError(null)} className="mb-6" />

        <div className="ui-stack ui-gap-6 pt-6">
          <section className="ui-card ui-card-strong">
            <div className="ui-card-corner-action">
              <button
                type="button"
                className="ui-icon-plain ui-icon-plain-danger"
                onClick={openLogout}
                aria-label={t("logout_button")}
                data-tooltip={t("logout_button")}
                data-tooltip-color="red"
                data-tooltip-position="bottom"
              >
                <IconLogout />
              </button>
            </div>
            <div className="ui-stack ui-gap-2 sm:flex-row sm:items-start sm:justify-between">
              <div className="ui-min-width-0 ui-card-corner-pad">
                <div className="ui-title-2 truncate">{t("home_greeting", { name: displayName })}</div>
                <div className="ui-text-sm ui-space-top-1">{t("home_welcome_back")}</div>
              </div>

              <div className="ui-row ui-wrap items-center ui-gap-2">
                <button
                  type="button"
                  onClick={openProfile}
                  className="ui-button ui-button-secondary ui-button-sm"
                  data-tooltip={t("home_edit_profile_tooltip")}
                  data-tooltip-color="blue"
                  data-tooltip-position="bottom"
                >
                  <IconUser />
                  {t("home_profile_button")}
                </button>
              </div>
            </div>
          </section>

          <section className="ui-card ui-card-strong">
            <DashboardSchedulerCard api={api} onError={setError} isAdmin={isAdmin} />
          </section>

          <section className="ui-card ui-card-strong">
            <DashboardRemindersCard api={api} onError={setError} token={token} utcSetting={me?.utc_setting === "utc" ? "utc" : "auto"} />
          </section>
        </div>
      </div>

      {logoutModal !== "closed" ? (
        <ModalShell
          title={t("logout_title")}
          subtitle={t("logout_confirm_question")}
          state={logoutModal}
          onClose={closeLogout}
          wrapFooter={false}
          footer={
            <div className="ui-modal-footer">
              <SecondaryButton
                type="button"
                className="ui-button-sm"
                onClick={closeLogout}
                disabled={logoutLoading}
                data-tooltip={t("common_back_esc")}
                data-tooltip-color="blue"
              >
                {t("common_back")}
              </SecondaryButton>
              <DangerButton
                type="button"
                onClick={confirmLogout}
                disabled={logoutLoading}
                data-tooltip={t("logout_button")}
                data-tooltip-color="red"
                className="ui-button-sm"
              >
                {logoutLoading ? (
                  <>
                    <Spinner className="text-white" />
                    {t("logout_loading")}
                  </>
                ) : (
                  t("logout_button")
                )}
              </DangerButton>
            </div>
          }
        />
      ) : null}

      {profileModal !== "closed" ? (
        <ModalShell
          title={t("profile_title")}
          subtitle={t("profile_subtitle")}
          state={profileModal}
          onClose={closeProfile}
          footer={
            <>
              <ErrorBanner error={profileError} onClear={() => setProfileError(null)} />
              <div className="ui-modal-footer">
                <DangerButton
                  type="button"
                  className="ui-button-sm"
                  onClick={closeProfile}
                  disabled={profileSaving}
                  data-tooltip={t("common_cancel_esc")}
                  data-tooltip-color="red"
                >
                  {t("common_cancel")}
                </DangerButton>
                <button
                  type="button"
                  onClick={saveProfile}
                  disabled={profileSaving}
                  data-tooltip={t("common_save")}
                  data-tooltip-color="blue"
                  className={cx("ui-button ui-button-primary ui-button-sm", profileSaving ? "opacity-60" : "")}
                >
                  {profileSaving ? (
                    <>
                      <Spinner className="text-white" />
                      {t("common_saving")}
                    </>
                  ) : (
                    t("common_save")
                  )}
                </button>
              </div>
            </>
          }
        >
          <div className="grid grid-cols-1 ui-gap-4 sm:grid-cols-3">
            <div className="sm:col-span-3">
              <TextField label={t("field_email")} value={me?.email ?? ""} onValueChange={() => {}} disabled />
            </div>
            <div className="sm:col-span-3">
              <DropdownField
                label={t("timezone_label")}
                value={profileUtcSetting}
                onValueChange={(v) => setProfileUtcSetting(v === "utc" ? "utc" : "auto")}
                placeholder={t("common_select_timezone_placeholder")}
                clearable={false}
                items={[
                  { value: "auto", label: t("timezone_auto", { timezone: deviceTimeZone }) },
                  { value: "utc", label: t("timezone_utc") },
                ]}
              />
            </div>
            <div className="sm:col-span-3">
              <DropdownField
                label={t("language_label")}
                value={profileLanguage}
                onValueChange={(v) => setProfileLanguage(v === "pt_br" ? "pt_br" : v === "es_es" ? "es_es" : "en_us")}
                placeholder={t("common_select_language_placeholder")}
                clearable={false}
                items={languageOptions}
              />
            </div>
            <TextField
              label={t("name_label")}
              value={profileName}
              onValueChange={setProfileName}
              onBlur={() => setProfileTouched((prev) => ({ ...prev, name: true }))}
              issue={profileNameIssue}
              showValidation={showProfileNameIssue}
            />
            <PhoneField
              inline
              label={t("phone_number_label")}
              value={profilePhone}
              onValueChange={setProfilePhone}
              onBlur={() => setProfileTouched((prev) => ({ ...prev, phone: true }))}
              issue={profilePhoneIssue}
              showValidation={showProfilePhoneIssue}
            />
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}
