export const CONSENT_STORAGE_KEY = "uyarcha_cookie_consent";
export const CONSENT_EVENT = "uyarcha_consent_changed";
export const REOPEN_CONSENT_EVENT = "uyarcha_reopen_consent";

export function getCookieConsent(): "accepted" | "declined" | null {
  if (typeof window === "undefined") return null;
  try {
    const value = localStorage.getItem(CONSENT_STORAGE_KEY);
    return value === "accepted" || value === "declined" ? value : null;
  } catch {
    return null;
  }
}

export function setCookieConsent(status: "accepted" | "declined") {
  if (typeof window === "undefined") return;
  try { localStorage.setItem(CONSENT_STORAGE_KEY, status); } catch { /* Storage may be unavailable. */ }
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: status }));
}

/**
 * Triggers the Cookie Consent banner to reappear so users can update their choices.
 */
export function reopenCookieConsent() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(REOPEN_CONSENT_EVENT));
}
