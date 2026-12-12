import { getCookieConsent } from "@/lib/cookieConsent";

type GoogleTag = (...args: unknown[]) => void;

export function googleTag() {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { gtag?: GoogleTag }).gtag;
}

export function analyticsPageDetails(pathname: string) {
  const referrer = document.referrer ? new URL(document.referrer) : undefined;
  return {
    page_location: window.location.origin + pathname,
    page_path: pathname,
    page_referrer: referrer ? referrer.origin + referrer.pathname : "",
  };
}

export function trackAnalyticsEvent(event: string, parameters: Record<string, string | number>) {
  if (typeof window === "undefined" || getCookieConsent() !== "accepted") return;
  googleTag()?.("event", event, { ...parameters, ...analyticsPageDetails(window.location.pathname) });
}
