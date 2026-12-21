import { EXTERNAL_APPLY_REL, applicationLink, automationJobColumns, indiaDate, isCurrentJob, isExpiredJob, jobIdPattern, jobMeta, jobPath, jobPosting, publicJobColumns, verifiedPostingDetails } from "../../src/lib/jobPages";
import type { Job } from "../../src/types/job";
import { directoryPath, SITE_URL } from "../../src/lib/seo";
import { escapeMarkup as esc, pagesPreview, siteHeaders, studyRead, type PagesContext } from "./pages";
import { renderPublicPage } from "./notesPage";

async function readJob(context: PagesContext, id: string) {
  const params = { select: `${publicJobColumns},${automationJobColumns}`, id: `eq.${id}`, status: "eq.published", limit: "1" };
  try {
    return (await studyRead<Job[]>(context.env, "jobs", params)).data[0];
  } catch (error) {
    if (!(error instanceof Error) || !error.message.includes("42703")) throw error;
    return (await studyRead<Job[]>(context.env, "jobs", { ...params, select: publicJobColumns })).data[0];
  }
}

export async function publicJobPage(context: PagesContext) {
  const { pathname } = new URL(context.request.url);
  const id = directoryPath(pathname).split("/")[2] || "";
  const unavailable = (status: 404 | 410 | 503) => {
    const title =
      status === 410
        ? "Job opening expired"
        : status === 404
          ? "Job opening unavailable"
          : "Job details temporarily unavailable";
    return renderPublicPage(context, {
      status, title: `${title} | Uyarcha`, description: title, path: "/jobs/", noIndex: true, ads: false,
      content: `<h1 class="font-display text-3xl font-bold">${title}</h1><p><a class="underline" href="/">Home</a> · <a class="underline" href="/blog/">Blog</a> · <a class="underline" href="/jobs/">Browse jobs</a></p>`,
    });
  };
  if (!jobIdPattern.test(id) || directoryPath(pathname) !== `/jobs/${id}/`) return unavailable(404);

  let job: Job | undefined;
  try {
    job = await readJob(context, id.toLowerCase());
  } catch {
    return unavailable(503);
  }
  if (!job) return unavailable(404);
  if (job.status === "published" && isExpiredJob(job)) return unavailable(410);
  if (!isCurrentJob(job)) return unavailable(404);
  if (pathname !== jobPath(job.id)) {
    const headers = siteHeaders(context.request, "text/plain; charset=utf-8");
    headers.set("Location", jobPath(job.id));
    headers.set("Cache-Control", "no-store");
    return new Response(null, { headers, status: 301 });
  }

  const application = applicationLink(job.application_url);
  const source = applicationLink(job.source_url, true);
  const posting = verifiedPostingDetails(job);
  const html = job.description.split(/\n\s*\n/).map((part) => `<p>${esc(part).replace(/\n/g, "<br>")}</p>`).join("");
  const schema = pagesPreview(context.request) ? undefined : jobPosting(job, html);
  return renderPublicPage(context, {
    ...jobMeta(job), ads: false, data: { id: "job-page-data", value: job },
    crumbs: [
      { label: "Home", path: "/" },
      { label: "Jobs", path: "/jobs/" },
      { label: job.title, path: jobPath(job.id) },
    ],
    structured: schema ? [schema] : [],
    content: `<a href="/jobs/" class="text-accent underline">Browse jobs</a>
      <article class="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-8">
        <h1 class="font-display text-3xl font-bold">${esc(job.title)}</h1>
        <p class="text-sm font-semibold text-muted-foreground">${[job.company_name, job.location, job.work_arrangement, job.employment_type].filter(Boolean).map(esc).join(" · ")}</p>
        <div class="space-y-3 break-words leading-relaxed">${html}</div>
        ${posting ? `<p>Originally posted <time datetime="${esc(posting.date_posted)}">${esc(posting.date_posted)}</time> · ${posting.city ? `${esc(posting.city)}, India` : "Open to remote applicants in India"}</p>` : ""}
        ${job.application_deadline ? `<p>Application deadline <time datetime="${esc(job.application_deadline)}">${esc(job.application_deadline)}</time> (India time)</p>` : ""}
        ${job.last_verified_at ? `<p>Employer link checked <time datetime="${esc(job.last_verified_at)}">${esc(indiaDate(new Date(job.last_verified_at)))}</time></p>` : ""}
        ${application ? `<a class="inline-flex rounded-lg bg-primary px-5 py-2.5 font-bold text-primary-foreground" href="${esc(application)}"${application.startsWith("mailto:") ? "" : ' target="_blank"'} rel="${EXTERNAL_APPLY_REL}">${source === application ? "Apply on the employer site" : "Apply now"}</a>` : ""}
        ${source && source !== application ? `<a class="underline" href="${esc(source)}" target="_blank" rel="nofollow noopener noreferrer">Employer source</a>` : ""}
      </article>`,
  });
}

export async function jobSitemap(context: PagesContext) {
  const headers = siteHeaders(context.request, "application/xml; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  const root = '<?xml version="1.0" encoding="UTF-8"?>\n';
  const namespace = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
  const response = (body: string, status = 200) => new Response(context.request.method === "HEAD" ? null : root + body, { headers, status });
  const pageParam = new URL(context.request.url).searchParams.get("page");
  const page = Number(pageParam || "1");
  if (!Number.isSafeInteger(page) || page < 1 || page > 5000) return response(`<urlset ${namespace}/>`, 404);
  const limit = 1000;
  try {
    const today = indiaDate();
    type SitemapJobRow = Pick<Job, "id" | "application_deadline" | "source_url" | "last_verified_at">;
    const baseParams = {
      status: "eq.published",
      and: `(or(published_at.is.null,published_at.lte.${new Date().toISOString()}),or(application_deadline.is.null,application_deadline.gte.${today}))`,
      order: "id",
      limit: String(limit),
      offset: String((page - 1) * limit),
    };
    let rows: Awaited<ReturnType<typeof studyRead<SitemapJobRow[]>>>;
    try {
      rows = await studyRead<SitemapJobRow[]>(context.env, "jobs", {
        ...baseParams,
        select: "id,application_deadline,source_url,last_verified_at",
      }, !pageParam);
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("42703")) throw error;
      rows = await studyRead<SitemapJobRow[]>(context.env, "jobs", {
        ...baseParams,
        select: "id,application_deadline",
      }, !pageParam);
    }
    if (!pageParam && rows.count > limit) {
      const indexes = Array.from({ length: Math.min(5000, Math.ceil(rows.count / limit)) }, (_, index) =>
        `<sitemap><loc>${SITE_URL}/jobs-sitemap.xml?page=${index + 1}</loc></sitemap>`);
      return response(`<sitemapindex ${namespace}>${indexes.join("\n")}</sitemapindex>`);
    }
    const verifyCutoff = Date.now() - 7 * 86400_000;
    const nodes = rows.data
      .filter((row) => {
        if (!jobIdPattern.test(row.id) || isExpiredJob(row)) return false;
        if (row.source_url) {
          const verifiedAt = row.last_verified_at ? Date.parse(row.last_verified_at) : Number.NaN;
          if (!Number.isFinite(verifiedAt) || verifiedAt < verifyCutoff) return false;
        }
        return true;
      })
      .map(({ id }) => `<url><loc>${SITE_URL}${jobPath(id)}</loc></url>`);
    return response(`<urlset ${namespace}>${nodes.join("\n")}</urlset>`, page > 1 && !nodes.length ? 404 : 200);
  } catch {
    return response(`<urlset ${namespace}/>`, 503);
  }
}
