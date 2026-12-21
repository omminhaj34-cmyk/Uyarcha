import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { Cookie, Check, SlidersHorizontal } from "lucide-react";
import {
  applyConsentModeUpdate,
  DENIED_CONSENT_PREFERENCES,
  getConsentPreferences,
  GRANTED_CONSENT_PREFERENCES,
  REOPEN_CONSENT_EVENT,
  saveConsentPreferences,
  type ConsentPreferences,
} from "@/lib/cookieConsent";

const CONSENT_OPTIONS: Array<{
  key: keyof ConsentPreferences;
  label: string;
  description: string;
}> = [
  {
    key: "analytics_storage",
    label: "Analytics storage",
    description: "Helps measure site performance and aggregate traffic.",
  },
  {
    key: "ad_storage",
    label: "Ad storage",
    description: "Enables storage related to advertising delivery.",
  },
  {
    key: "ad_user_data",
    label: "Ad user data",
    description: "Allows sending user data to Google for advertising purposes.",
  },
  {
    key: "ad_personalization",
    label: "Ad personalization",
    description: "Controls whether ads can be personalized.",
  },
];

export const CookieConsent = () => {
  const [isVisible, setIsVisible] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [draft, setDraft] = useState<ConsentPreferences>(() => ({
    ...(getConsentPreferences() ?? DENIED_CONSENT_PREFERENCES),
  }));

  useEffect(() => {
    const saved = getConsentPreferences();
    if (saved) {
      applyConsentModeUpdate(saved);
      return;
    }
    const timer = setTimeout(() => setIsVisible(true), 1200);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const handleReopen = () => {
      setDraft({ ...(getConsentPreferences() ?? DENIED_CONSENT_PREFERENCES) });
      setManageOpen(true);
      setIsVisible(true);
    };
    window.addEventListener(REOPEN_CONSENT_EVENT, handleReopen);
    return () => window.removeEventListener(REOPEN_CONSENT_EVENT, handleReopen);
  }, []);

  const handleAccept = () => {
    const next = { ...GRANTED_CONSENT_PREFERENCES };
    setDraft(next);
    saveConsentPreferences(next);
    setManageOpen(false);
    setIsVisible(false);
  };

  const handleReject = () => {
    const next = { ...DENIED_CONSENT_PREFERENCES };
    setDraft(next);
    saveConsentPreferences(next);
    setManageOpen(false);
    setIsVisible(false);
  };

  const handleSaveChoices = () => {
    saveConsentPreferences(draft);
    setManageOpen(false);
    setIsVisible(false);
  };

  if (!isVisible) return null;

  return (
    <div
      role="region"
      aria-label="Cookie and Privacy Consent"
      className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-lg z-50 animate-in fade-in slide-in-from-bottom-5 duration-300"
    >
      <div className="bg-card/95 backdrop-blur-md border border-border p-5 rounded-2xl shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-accent/10 text-accent flex items-center justify-center flex-shrink-0">
            <Cookie size={20} aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="text-sm font-bold tracking-tight text-foreground">Cookie & Privacy Preferences</h3>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Uyarcha uses essential storage for site operation. Analytics and advertising storage remain denied unless you accept or customize your preferences.
            </p>
          </div>
        </div>

        {manageOpen && (
          <div className="space-y-2.5 pt-2 border-t border-border/60">
            {CONSENT_OPTIONS.map((item) => {
              const checked = draft[item.key] === "granted";
              return (
                <label
                  key={item.key}
                  className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-background/60 p-2.5 text-xs cursor-pointer"
                >
                  <span>
                    <span className="font-semibold text-foreground block">{item.label}</span>
                    <span className="text-muted-foreground">{item.description}</span>
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(event) =>
                      setDraft((prev) => ({
                        ...prev,
                        [item.key]: event.target.checked ? "granted" : "denied",
                      }))
                    }
                    className="mt-0.5 h-4 w-4 accent-accent shrink-0"
                  />
                </label>
              );
            })}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
          <Link
            to="/privacy-policy/"
            reloadDocument
            className="text-[11px] font-medium text-muted-foreground hover:text-accent underline transition-colors"
          >
            Privacy Policy
          </Link>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleReject}
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted transition-colors"
            >
              Reject
            </button>
            <button
              type="button"
              onClick={() => setManageOpen((prev) => !prev)}
              className="px-3 py-1.5 rounded-lg border border-border text-xs font-semibold text-foreground hover:bg-muted transition-colors inline-flex items-center gap-1"
            >
              <SlidersHorizontal size={12} aria-hidden="true" />
              <span>Manage choices</span>
            </button>
            {manageOpen ? (
              <button
                type="button"
                onClick={handleSaveChoices}
                className="px-4 py-1.5 rounded-lg bg-accent text-accent-foreground text-xs font-bold hover:opacity-90 shadow-md shadow-accent/20 transition-all flex items-center gap-1.5"
              >
                <Check size={14} aria-hidden="true" /> Save choices
              </button>
            ) : (
              <button
                type="button"
                onClick={handleAccept}
                className="px-4 py-1.5 rounded-lg bg-accent text-accent-foreground text-xs font-bold hover:opacity-90 shadow-md shadow-accent/20 transition-all flex items-center gap-1.5"
              >
                <Check size={14} aria-hidden="true" /> Accept
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default CookieConsent;
