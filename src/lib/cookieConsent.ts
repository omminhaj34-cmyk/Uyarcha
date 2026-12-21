export const CONSENT_STORAGE_KEY = "uyarcha_cookie_consent";
export const CONSENT_PREFERENCES_KEY = "uyarcha_consent_preferences";
export const CONSENT_EVENT = "uyarcha_consent_changed";
export const REOPEN_CONSENT_EVENT = "uyarcha_reopen_consent";

export type ConsentChoice = "granted" | "denied";

export interface ConsentPreferences {
  ad_storage: ConsentChoice;
  ad_user_data: ConsentChoice;
  ad_personalization: ConsentChoice;
  analytics_storage: ConsentChoice;
}

export const DENIED_CONSENT_PREFERENCES: ConsentPreferences = {
  ad_storage: "denied",
  ad_user_data: "denied",
  ad_personalization: "denied",
  analytics_storage: "denied",
};

export const GRANTED_CONSENT_PREFERENCES: ConsentPreferences = {
  ad_storage: "granted",
  ad_user_data: "granted",
  ad_personalization: "granted",
  analytics_storage: "granted",
};

function isConsentChoice(value: unknown): value is ConsentChoice {
  return value === "granted" || value === "denied";
}

export function applyConsentModeUpdate(preferences: ConsentPreferences) {
  if (typeof window === "undefined") return;
  const gtag = (window as Window & { gtag?: (...args: unknown[]) => void }).gtag;
  if (typeof gtag === "function") {
    gtag("consent", "update", { ...preferences });
  }
}

export function getConsentPreferences(): ConsentPreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(CONSENT_PREFERENCES_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ConsentPreferences>;
      if (
        isConsentChoice(parsed.ad_storage) &&
        isConsentChoice(parsed.ad_user_data) &&
        isConsentChoice(parsed.ad_personalization) &&
        isConsentChoice(parsed.analytics_storage)
      ) {
        return {
          ad_storage: parsed.ad_storage,
          ad_user_data: parsed.ad_user_data,
          ad_personalization: parsed.ad_personalization,
          analytics_storage: parsed.analytics_storage,
        };
      }
    }
    const legacy = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (legacy === "accepted") return { ...GRANTED_CONSENT_PREFERENCES };
    if (legacy === "declined") return { ...DENIED_CONSENT_PREFERENCES };
    return null;
  } catch {
    return null;
  }
}

export function getCookieConsent(): "accepted" | "declined" | null {
  const preferences = getConsentPreferences();
  if (!preferences) return null;
  return preferences.analytics_storage === "granted" ? "accepted" : "declined";
}

export function saveConsentPreferences(preferences: ConsentPreferences) {
  if (typeof window === "undefined") return;
  const status = preferences.analytics_storage === "granted" ? "accepted" : "declined";
  try {
    localStorage.setItem(CONSENT_PREFERENCES_KEY, JSON.stringify(preferences));
    localStorage.setItem(CONSENT_STORAGE_KEY, status);
  } catch {
    /* Storage may be unavailable. */
  }
  applyConsentModeUpdate(preferences);
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: status }));
}

export function setCookieConsent(status: "accepted" | "declined") {
  saveConsentPreferences(
    status === "accepted" ? GRANTED_CONSENT_PREFERENCES : DENIED_CONSENT_PREFERENCES,
  );
}

/**
 * Triggers the Cookie Consent banner to reappear so users can update their choices.
 */
export function reopenCookieConsent() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REOPEN_CONSENT_EVENT));
}
