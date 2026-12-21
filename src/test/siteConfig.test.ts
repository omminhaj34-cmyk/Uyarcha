import { beforeEach, describe, expect, it, vi } from "vitest";
import { publicPages } from "@/lib/seo";
import { ADS_ENABLED, areAdSlotsEnabled, authorSlug, DEFAULT_SITE_TAGLINE } from "@/lib/siteConfig";
import { defaultStudySettings } from "@/lib/study";

const mockState = vi.hoisted(() => ({
  responses: [] as Array<{ data: unknown; error: { code?: string; message: string } | null }>,
  selectedColumns: [] as string[],
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({
      select: (columns: string) => {
        mockState.selectedColumns.push(columns);
        return {
          eq: () => ({
            maybeSingle: async () =>
              mockState.responses.shift() ?? { data: null, error: null },
          }),
        };
      },
    }),
  },
}));

import { getStudySettings } from "@/lib/studyApi";

describe("siteConfig and settings fallback", () => {
  beforeEach(() => {
    mockState.responses = [];
    mockState.selectedColumns = [];
  });

  it("keeps ad slots disabled while ADS_ENABLED is false even when DB ads_enabled is true", () => {
    expect(ADS_ENABLED).toBe(false);
    expect(areAdSlotsEnabled(true)).toBe(false);
    expect(areAdSlotsEnabled(false)).toBe(false);
    expect(areAdSlotsEnabled(null)).toBe(false);
  });

  it("keeps the default tagline synchronized across homepage metadata and site settings defaults", () => {
    expect(publicPages["/"].description).toBe(DEFAULT_SITE_TAGLINE);
    expect(defaultStudySettings.footer_tagline).toBe(DEFAULT_SITE_TAGLINE);
  });

  it("normalizes author names into URL-safe slugs with a safe fallback", () => {
    expect(authorSlug("Uyarcha Team")).toBe("uyarcha-team");
    expect(authorSlug("  Dr. A. P. J. Kalam!  ")).toBe("dr-a-p-j-kalam");
    expect(authorSlug("")).toBe("uyarcha-team");
    expect(authorSlug(null)).toBe("uyarcha-team");
  });

  it("falls back to legacy 4-column site_settings select when new migration columns are absent (42703)", async () => {
    mockState.responses.push(
      {
        data: null,
        error: {
          code: "42703",
          message: "column site_settings.footer_tagline does not exist",
        },
      },
      {
        data: {
          notes_heading: "University Notes",
          notes_intro: "Curated study guides",
          notes_index_enabled: true,
          ads_enabled: true,
        },
        error: null,
      },
    );

    const settings = await getStudySettings();

    expect(mockState.selectedColumns).toHaveLength(2);
    expect(mockState.selectedColumns[1]).toBe(
      "notes_heading,notes_intro,notes_index_enabled,ads_enabled",
    );
    expect(settings).toEqual({
      ...defaultStudySettings,
      notes_heading: "University Notes",
      notes_intro: "Curated study guides",
      notes_index_enabled: true,
      ads_enabled: true,
    });
  });
});
