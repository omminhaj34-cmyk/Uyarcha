import { useEffect } from "react";
import { useLocation } from "react-router-dom";
import { CONSENT_EVENT, getCookieConsent } from "@/lib/cookieConsent";
import { analyticsPageDetails, googleTag } from "@/lib/analytics";

export default function PortalTracking() {
  const { pathname } = useLocation();
  useEffect(() => {
    const gtag = googleTag();
    if (!gtag) return;
    const page = analyticsPageDetails(pathname);
    gtag("set", page);
    const apply = () => {
      const allowed = getCookieConsent() === "accepted";
      gtag("consent", "update", { analytics_storage: allowed ? "granted" : "denied" });
      if (allowed) gtag("event", "page_view", page);
    };
    apply();
    window.addEventListener(CONSENT_EVENT, apply);
    return () => window.removeEventListener(CONSENT_EVENT, apply);
  }, [pathname]);
  return null;
}
