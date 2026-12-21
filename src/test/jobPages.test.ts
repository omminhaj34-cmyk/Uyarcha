// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { jobSitemap, publicJobPage } from "../../functions/_shared/jobPages";
import type { PagesContext } from "../../functions/_shared/pages";
import { EXTERNAL_APPLY_REL, applicationLink, isCurrentJob, jobPath, jobPosting, validateApplicationInput } from "@/lib/jobPages";
import type { Job } from "@/types/job";

const id = "ff730043-6cd8-4e43-aa8d-afddf6ecfd93";
const job: Job = {
  id, title: "Platform Engineer", company_name: "Fixture Co", role: "Engineering",
  description: "Maintain deployment workflows. <script>blocked()</script>", status: "published",
  work_arrangement: "Remote", employment_type: "Contract", location: "India",
  created_at: "2025-01-01", published_at: "2025-01-02", last_verified_at: new Date().toISOString(),
  application_deadline: "2099-12-31",
  application_url: "https://jobs.lever.co/fixture/test/apply", source_url: "https://jobs.lever.co/fixture/test/apply",
  jobposting_details: { country: "IN", date_posted: "2025-01-01" },
};

function context(path: string, method = "GET", origin = "https://uyarcha.tech"): PagesContext {
  return {
    request: new Request(origin + path, { method }),
    env: {
      VITE_SUPABASE_URL: "https://db.example.test",
      VITE_SUPABASE_ANON_KEY: "sb_publishable_fixture",
      ASSETS: { fetch: async () => new Response(
        '<head><title>Uyarcha</title><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=fake"></script></head><body><div id="root"></div></body>',
      ) },
    },
  };
}

afterEach(() => vi.unstubAllGlobals());

describe("job availability and structured data", () => {
  it("enforces the India deadline boundary and verification window", () => {
    expect(isCurrentJob({ ...job, application_deadline: "2026-12-14" }, new Date("2026-12-14T18:29:59Z"))).toBe(true);
    expect(isCurrentJob({ ...job, application_deadline: "2026-12-14" }, new Date("2026-12-14T18:30:00Z"))).toBe(false);
    expect(isCurrentJob({ ...job, last_verified_at: "2025-01-03" })).toBe(false);
  });

  it("gates markup on approval metadata and rejects an expired vacancy", () => {
    expect(jobPosting(job, "<p>Approved description.</p>")).toMatchObject({
      "@type": "JobPosting",
      datePosted: "2025-01-01",
      jobLocationType: "TELECOMMUTE",
      applicantLocationRequirements: { name: "India" },
      employmentType: "CONTRACTOR",
    });
    expect(jobPosting({ ...job, jobposting_details: null }, "draft")).toBeUndefined();
    expect(jobPosting({ ...job, application_deadline: undefined }, "missing deadline")).toBeUndefined();
    expect(jobPosting({ ...job, application_deadline: "2026-02-31" }, "invalid calendar deadline")).toBeUndefined();
    expect(jobPosting({ ...job, application_deadline: "2025-01-03" }, "expired")).toBeUndefined();
    expect(jobPosting({ ...job, work_arrangement: "Hybrid" }, "unknown city")).toBeUndefined();
  });

  it("validates mailto:, rejects https://user@host URLs, detects shorteners, and never exposes Cloudflare email protection", () => {
    expect(applicationLink("career@domain.com")).toBe("mailto:career@domain.com");
    expect(applicationLink("mailto:hr@domain.com")).toBe("mailto:hr@domain.com");
    expect(applicationLink("https://career@domain.com")).toBeNull();
    expect(validateApplicationInput("https://career@domain.com").ok).toBe(false);
    expect(validateApplicationInput("https://tinyurl.com/abc123")).toMatchObject({
      ok: true,
      normalized: "https://tinyurl.com/abc123",
      isShortener: true,
    });
    expect(validateApplicationInput("https://uyarcha.tech/cdn-cgi/l/email-protection").ok).toBe(false);
    expect(applicationLink("https://uyarcha.tech/cdn-cgi/l/email-protection")).toBeNull();
    // Cloudflare XOR encoded "hr@co.in" with key 0x10
    const cfEncoded = "https://uyarcha.tech/cdn-cgi/l/email-protection#10786250737f3e797e";
    const resolved = applicationLink(cfEncoded);
    expect(resolved).toBe("mailto:hr@co.in");
    expect(resolved).not.toContain("email-protection");
  });
});

describe("Cloudflare job pages", () => {
  it("renders an active vacancy and safe canonical markup without an ad loader", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([job]))));
    const response = await publicJobPage(context(jobPath(id)));
    const html = await response.text();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(html).toContain(`<link rel="canonical" href="https://uyarcha.tech${jobPath(id)}">`);
    expect(html).toContain("Platform Engineer");
    expect(html).toContain('"@type":"JobPosting"');
    expect(html).toContain(`rel="${EXTERNAL_APPLY_REL}"`);
    expect(html).toContain('target="_blank"');
    expect(html).toContain("&lt;script&gt;blocked()");
    expect(html).not.toContain("<script>blocked()");
    expect(html).not.toContain("adsbygoogle");
    const preview = await publicJobPage(context(jobPath(id), "GET", "https://example.pages.dev"));
    expect(preview.headers.get("x-robots-tag")).toBe("noindex");
    expect(await preview.text()).not.toContain('"@type":"JobPosting"');
  });

  it("returns 410 Gone with noindex for an expired published job", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ ...job, application_deadline: "2025-01-03" }]))));
    const response = await publicJobPage(context(jobPath(id)));
    expect(response.status).toBe(410);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    const html = await response.text();
    expect(html).toContain("Job opening expired");
    expect(html).not.toContain("JobPosting");
  });

  it("returns a genuine 404 for a hidden vacancy and no structured data", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify([{ ...job, status: "draft" }]))));
    const response = await publicJobPage(context(jobPath(id)));
    expect(response.status).toBe(404);
    expect(response.headers.get("x-robots-tag")).toBe("noindex");
    const html = await response.text();
    expect(html).not.toContain(job.title);
    expect(html).not.toContain("JobPosting");
  });

  it("reads live published IDs for the jobs sitemap and excludes expired deadlines or stale automated jobs", async () => {
    const expiredId = "00000000-0000-4000-8000-000000000001";
    const staleAutoId = "00000000-0000-4000-8000-000000000002";
    const fetch = vi.fn(async (request: URL) => {
      expect(request.searchParams.get("status")).toBe("eq.published");
      return new Response(
        JSON.stringify([
          { id },
          { id: expiredId, application_deadline: "2025-01-03" },
          {
            id: staleAutoId,
            application_deadline: "2099-12-31",
            source_url: "https://jobs.lever.co/fixture/stale",
            last_verified_at: "2025-01-03T00:00:00.000Z",
          },
        ]),
        { headers: { "Content-Range": "0-2/3" } },
      );
    });
    vi.stubGlobal("fetch", fetch);
    const response = await jobSitemap(context("/jobs-sitemap.xml"));
    const xml = await response.text();
    expect(response.status).toBe(200);
    expect(xml).toContain(`<loc>https://uyarcha.tech${jobPath(id)}</loc>`);
    expect(xml).not.toContain(expiredId);
    expect(xml).not.toContain(staleAutoId);
  });
});
