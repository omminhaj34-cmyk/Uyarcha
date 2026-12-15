// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { jobSitemap, publicJobPage } from "../../functions/_shared/jobPages";
import type { PagesContext } from "../../functions/_shared/pages";
import { isCurrentJob, jobPath, jobPosting } from "@/lib/jobPages";
import type { Job } from "@/types/job";

const id = "ff730043-6cd8-4e43-aa8d-afddf6ecfd93";
const job: Job = {
  id, title: "Platform Engineer", company_name: "Fixture Co", role: "Engineering",
  description: "Maintain deployment workflows. <script>blocked()</script>", status: "published",
  work_arrangement: "Remote", employment_type: "Contract", location: "India",
  created_at: "2025-01-01", published_at: "2025-01-02", last_verified_at: new Date().toISOString(),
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
    expect(jobPosting({ ...job, application_deadline: "2025-01-03" }, "expired")).toBeUndefined();
    expect(jobPosting({ ...job, work_arrangement: "Hybrid" }, "unknown city")).toBeUndefined();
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
    expect(html).toContain("&lt;script&gt;blocked()");
    expect(html).not.toContain("<script>blocked()");
    expect(html).not.toContain("adsbygoogle");
    const preview = await publicJobPage(context(jobPath(id), "GET", "https://example.pages.dev"));
    expect(preview.headers.get("x-robots-tag")).toBe("noindex");
    expect(await preview.text()).not.toContain('"@type":"JobPosting"');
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

  it("reads live published IDs for the jobs sitemap", async () => {
    const fetch = vi.fn(async (request: URL) => {
      expect(request.searchParams.get("status")).toBe("eq.published");
      return new Response(JSON.stringify([{ id }]), { headers: { "Content-Range": "0-0/1" } });
    });
    vi.stubGlobal("fetch", fetch);
    const response = await jobSitemap(context("/jobs-sitemap.xml"));
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`<loc>https://uyarcha.tech${jobPath(id)}</loc>`);
  });
});
