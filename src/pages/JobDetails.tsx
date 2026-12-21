import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import Layout from "@/components/Layout";
import Seo from "@/components/Seo";
import { trackPortalEvent } from "@/lib/portalAnalytics";
import { EXTERNAL_APPLY_REL, applicationLink, indiaDate, isCurrentJob, jobIdPattern, jobMeta, verifiedPostingDetails } from "@/lib/jobPages";
import { getPublishedJob } from "@/queries/jobs";
import type { Job } from "@/types/job";

function edgeJob(id: string): Job | undefined {
  const node = typeof document === "undefined" ? null : document.getElementById("job-page-data");
  if (!node?.textContent) return undefined;
  try {
    const job: Job = JSON.parse(node.textContent);
    return job.id === id && isCurrentJob(job) ? job : undefined;
  } catch {
    return undefined;
  }
}

export default function JobDetails() {
  const id = (useParams().jobId ?? "").toLowerCase();
  const { data, isLoading, isError } = useQuery({
    queryKey: ["public-job", id],
    queryFn: ({ signal }) => getPublishedJob(id, signal),
    initialData: () => edgeJob(id),
    enabled: jobIdPattern.test(id),
    staleTime: 0,
  });
  const job = data && isCurrentJob(data) ? data : null;
  const link = applicationLink(job?.application_url);
  const source = applicationLink(job?.source_url, true);
  const posting = job && verifiedPostingDetails(job);

  return (
    <Layout>
      <div className="container max-w-4xl space-y-5 py-10 sm:py-14">
        <Link to="/jobs/" className="text-sm font-semibold text-accent underline">Browse jobs</Link>
        {job ? (
          <article className="space-y-5 rounded-xl border border-border bg-card p-5 sm:p-8">
            <Seo
              {...jobMeta(job)}
              breadcrumbs={[
                { label: "Home", path: "/" },
                { label: "Jobs", path: "/jobs/" },
                { label: job.title, path: jobMeta(job).path },
              ]}
            />
            <h1 className="font-display text-3xl font-bold text-foreground">{job.title}</h1>
            <p className="text-sm font-semibold text-muted-foreground">{[job.company_name, job.location, job.work_arrangement, job.employment_type].filter(Boolean).join(" · ")}</p>
            <p className="whitespace-pre-line break-words leading-relaxed text-foreground">{job.description}</p>
            {posting && <p>Originally posted <time dateTime={posting.date_posted}>{posting.date_posted}</time>
              {posting.city ? ` · ${posting.city}, India` : " · Open to remote applicants in India"}</p>}
            {job.application_deadline && <p>Application deadline <time dateTime={job.application_deadline}>{job.application_deadline}</time> (India time)</p>}
            {job.last_verified_at && <p>Employer link checked <time dateTime={job.last_verified_at}>{indiaDate(new Date(job.last_verified_at))}</time></p>}
            <div className="flex flex-wrap items-center gap-3">
              {link && (
                <a
                  href={link}
                  target={link.startsWith("mailto:") ? undefined : "_blank"}
                  rel={EXTERNAL_APPLY_REL}
                  onClick={() => trackPortalEvent("job_apply_click", { job_id: job.id, employment_type: job.employment_type }, job.id)}
                  className="rounded-lg bg-primary px-5 py-2.5 font-bold text-primary-foreground"
                >
                  {source === link ? "Apply on the employer site" : "Apply now"}
                </a>
              )}
              {source && source !== link && (
                <a href={source} target="_blank" rel="nofollow noopener noreferrer" className="underline">
                  Employer source
                </a>
              )}
            </div>
          </article>
        ) : (
          <>
            <Seo title="Job availability | Uyarcha" noIndex />
            <h1 className="font-display text-3xl font-bold">{isLoading ? "Loading job…" : isError ? "Job details temporarily unavailable" : "Job opening unavailable"}</h1>
            <p className="flex flex-wrap gap-4 text-sm font-semibold">
              <Link to="/" className="text-accent underline">Back to Home</Link>
              <Link to="/blog/" className="text-accent underline">Browse Blog</Link>
              <Link to="/jobs/" className="text-accent underline">Browse Jobs</Link>
            </p>
          </>
        )}
      </div>
    </Layout>
  );
}
