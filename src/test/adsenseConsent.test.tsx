import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdSlot from "@/components/AdSlot";
import CookieConsent from "@/components/CookieConsent";
import { canRenderAdSlot } from "@/lib/adSlot";
import { DENIED_CONSENT_PREFERENCES, GRANTED_CONSENT_PREFERENCES } from "@/lib/cookieConsent";
import indexHtml from "../../index.html?raw";

describe("AdSense gating and Consent Mode v2", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("places Consent Mode v2 denied defaults (with wait_for_update: 500) before the AdSense script and meta tag in index.html", () => {
    const html = indexHtml;
    const consentPos = html.indexOf("gtag('consent', 'default'");
    const scriptPos = html.indexOf("https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-8996208740213790");

    expect(html).toContain('<meta name="google-adsense-account" content="ca-pub-8996208740213790" />');
    expect(consentPos).toBeGreaterThan(-1);
    expect(scriptPos).toBeGreaterThan(consentPos);
    expect(html).toContain("ad_storage: 'denied'");
    expect(html).toContain("ad_user_data: 'denied'");
    expect(html).toContain("ad_personalization: 'denied'");
    expect(html).toContain("analytics_storage: 'denied'");
    expect(html).toContain("wait_for_update: 500");
  });

  it("calls gtag('consent', 'update', ...) on Accept, Reject, and Manage choices", () => {
    const gtag = vi.fn();
    vi.stubGlobal("gtag", gtag);

    const { rerender } = render(
      <MemoryRouter>
        <CookieConsent />
      </MemoryRouter>,
    );

    act(() => {
      vi.advanceTimersByTime(1300);
    });

    fireEvent.click(screen.getByRole("button", { name: /^Accept$/i }));
    expect(gtag).toHaveBeenCalledWith("consent", "update", GRANTED_CONSENT_PREFERENCES);

    localStorage.clear();
    gtag.mockClear();

    rerender(
      <MemoryRouter initialEntries={["/blog/"]}>
        <CookieConsent key="second" />
      </MemoryRouter>,
    );

    act(() => {
      vi.advanceTimersByTime(1300);
    });

    fireEvent.click(screen.getByRole("button", { name: /^Reject$/i }));
    expect(gtag).toHaveBeenCalledWith("consent", "update", DENIED_CONSENT_PREFERENCES);

    localStorage.clear();
    gtag.mockClear();

    rerender(
      <MemoryRouter initialEntries={["/about/"]}>
        <CookieConsent key="third" />
      </MemoryRouter>,
    );

    act(() => {
      vi.advanceTimersByTime(1300);
    });

    fireEvent.click(screen.getByRole("button", { name: /Manage choices/i }));
    fireEvent.click(screen.getByLabelText(/Analytics storage/i));
    fireEvent.click(screen.getByRole("button", { name: /Save choices/i }));

    expect(gtag).toHaveBeenCalledWith("consent", "update", {
      ...DENIED_CONSENT_PREFERENCES,
      analytics_storage: "granted",
    });
  });

  it("renders zero <ins class='adsbygoogle'> elements while ADS_ENABLED is false and enforces route/wordCount guards", () => {
    const { container } = render(
      <MemoryRouter initialEntries={["/article/sample/"]}>
        <AdSlot slotId="article-in-content" wordCount={1200} />
      </MemoryRouter>,
    );

    expect(container.querySelectorAll("ins.adsbygoogle")).toHaveLength(0);
    expect(
      canRenderAdSlot({ dbAdsEnabled: true, pathname: "/article/sample/", wordCount: 900 }),
    ).toBe(false);
    expect(
      canRenderAdSlot({ dbAdsEnabled: true, pathname: "/contact/", wordCount: 900 }),
    ).toBe(false);
    expect(
      canRenderAdSlot({ dbAdsEnabled: true, pathname: "/article/sample/", wordCount: 400 }),
    ).toBe(false);
  });
});
