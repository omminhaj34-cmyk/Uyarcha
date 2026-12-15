import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { refreshCmsOverview } from "@/lib/cmsQueryKeys";
import { reviewJob, runJobEngine, type Collection, type DraftOutcome, type JobReview, type LinkOutcome } from "@/lib/jobAutomation";
import type { Job } from "@/types/job";

export function useRefreshJobs() {
  const client = useQueryClient();
  return async () => {
    refreshCmsOverview(client);
    await Promise.all([
      client.invalidateQueries({ queryKey: ["admin-jobs"] }),
      client.invalidateQueries({ queryKey: ["job-automation-reviews"] }),
      client.invalidateQueries({ queryKey: ["public-jobs"] }),
    ]);
  };
}

function failureMessage(error: unknown) {
  return error && typeof error === "object" && "message" in error ? String(error.message) : "The request failed.";
}

export function JobAutomationPanel({ pending, published, rejected, pendingOnly, onPending }: {
  pending: number; published: number; rejected: number; pendingOnly: boolean; onPending: () => void;
}) {
  const [collection, setCollection] = useState<Collection>();
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const [newJobs, setNewJobs] = useState(0);
  const [duplicates, setDuplicates] = useState(0);
  const [flagged, setFlagged] = useState(0);
  const [errors, setErrors] = useState<string[]>([]);
  const [lastRun, setLastRun] = useState<string>();
  const refresh = useRefreshJobs();

  async function collect() {
    setBusy(true);
    setCollection(undefined);
    setErrors([]);
    setProgress(0);
    setNewJobs(0);
    setDuplicates(0);
    setFlagged(0);
    try {
      const batch = await runJobEngine<Collection>("/collect");
      setCollection(batch);
      setDuplicates(batch.duplicates);
      setErrors(batch.errors);
      setLastRun(batch.collected_at);
    } catch (error) {
      setErrors([failureMessage(error)]);
    } finally {
      setBusy(false);
    }
  }

  async function analyze() {
    if (!collection || busy) return;
    setBusy(true);
    for (const item of collection.candidates) {
      try {
        const result = await runJobEngine<DraftOutcome>("/drafts", item);
        if (result.state === "saved") setNewJobs((count) => count + 1);
        if (result.state === "duplicate") setDuplicates((count) => count + 1);
        if (result.flagged || !["saved", "duplicate"].includes(result.state)) setFlagged((count) => count + 1);
        if (result.message) setErrors((previous) => [...previous, `${item.title} · ${result.message}`]);
      } catch (error) {
        setErrors((previous) => [...previous, `${item.title} · ${failureMessage(error)}`]);
      } finally {
        setProgress((count) => count + 1);
      }
    }
    setLastRun(new Date().toISOString());
    setBusy(false);
    await refresh();
  }

  const stats = [
    ["Discovered", collection?.discovered ?? 0], ["New drafts", newJobs], ["Duplicates", duplicates],
    ["Flagged or skipped", flagged], ["Pending approval", pending], ["Published", published], ["Rejected", rejected],
  ];

  return (
    <section className="space-y-4 rounded-xl border border-border bg-card p-5" aria-labelledby="job-automation-heading">
      <h2 id="job-automation-heading" className="font-display text-xl font-bold">Job automation</h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" disabled={busy} onClick={collect}>Collect jobs</Button>
        <Button type="button" variant="outline" disabled={busy || !collection?.candidates.length || progress > 0} onClick={analyze}>
          Run AI analysis and save drafts
        </Button>
        <Button type="button" variant={pendingOnly ? "default" : "outline"} aria-pressed={pendingOnly} onClick={onPending}>
          View pending review
        </Button>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4 xl:grid-cols-7" aria-live="polite">
        {stats.map(([label, value]) => (
          <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="text-lg font-bold">{value}</dd></div>
        ))}
      </dl>
      {busy && <p className="text-sm" role="status">{collection ? `Analyzed ${progress} of ${collection.candidates.length}` : "Collecting employer postings…"}</p>}
      {lastRun && <p className="text-xs text-muted-foreground">Last execution in this view <time dateTime={lastRun}>{new Date(lastRun).toLocaleString()}</time></p>}
      {collection && progress === 0 && <p className="text-sm text-muted-foreground">{collection.candidates.length} shortlisted for this run.</p>}
      {!!errors.length && <ul className="list-disc space-y-1 pl-5 text-sm text-destructive" aria-label="Automation errors">
        {errors.map((message, index) => <li key={index}>{message}</li>)}
      </ul>}
    </section>
  );
}

export function JobReviewControls({ job, review, onEdit }: { job: Job; review: JobReview; onEdit: () => void }) {
  const [busy, setBusy] = useState(false);
  const [authorizeSchema, setAuthorizeSchema] = useState(false);
  const [postingDate, setPostingDate] = useState("");
  const [city, setCity] = useState("");
  const refresh = useRefreshJobs();
  const checked = review.verified_at
    && Date.now() - new Date(review.verified_at).getTime() < 24 * 60 * 60 * 1000
    && review.link_state === "verified";

  async function perform(action: "verify" | "approve" | "reject" | "publish") {
    setBusy(true);
    try {
      if (action === "verify") {
        const result = await runJobEngine<LinkOutcome>(`/drafts/${job.id}/verify`);
        if (result.state === "verified") toast.success(result.message);
        else toast.warning(result.message);
      } else {
        const posting = action === "approve" && authorizeSchema
          ? { date_posted: postingDate, country: "IN", city: job.work_arrangement === "Remote" ? null : city.trim() }
          : undefined;
        await reviewJob(job, action, posting);
        toast.success({ approve: "Job approved", reject: "Job rejected", publish: "Approved job published" }[action]);
      }
    } catch (error) {
      toast.error(failureMessage(error));
    } finally {
      await refresh();
      setBusy(false);
    }
  }

  return (
    <details className="min-w-[14rem] text-left whitespace-normal">
      <summary className="cursor-pointer font-semibold text-accent">Review job details</summary>
      <div className="mt-3 space-y-3 text-xs text-muted-foreground">
        <p className="capitalize">{review.review_status} · Link {review.link_state}</p>
        {job.source_url?.startsWith("https://") && <a href={job.source_url} target="_blank" rel="noreferrer" className="underline">Official employer source</a>}
        <p>Experience <strong>{review.ai_classification.experience?.replace(/_/g, " ") ?? "Review"}</strong> · Fresher eligibility <strong>{review.ai_classification.fresher_eligibility ?? "Review"}</strong></p>
        {!!review.ai_classification.reasons?.length && <ul className="list-disc space-y-1 pl-4">
          {review.ai_classification.reasons.map((reason) => <li key={reason}>{reason}</li>)}
        </ul>}
        <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => perform("verify")}>Check application link</Button>
        {job.status === "draft" && <>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onEdit}>Edit draft</Button>
          {!checked && <p>Check the application link before approving or publishing.</p>}
          {review.review_status !== "approved" && <details>
            <summary className="cursor-pointer">Google Jobs eligibility</summary>
            <label className="mt-2 flex items-start gap-2">
              <input type="checkbox" checked={authorizeSchema} onChange={(event) => setAuthorizeSchema(event.target.checked)} />
              <span>I verified employer authorization, the published description, the original posting date, and the Indian job location or remote eligibility.</span>
            </label>
            {authorizeSchema && <div className="mt-2 space-y-2">
              <label className="block">Original posting date <input type="date" value={postingDate} onChange={(event) => setPostingDate(event.target.value)} className="block rounded border bg-background p-1" /></label>
              {job.work_arrangement !== "Remote" && <label className="block">City <input value={city} onChange={(event) => setCity(event.target.value)} maxLength={120} className="block rounded border bg-background p-1" /></label>}
            </div>}
          </details>}
          <div className="flex flex-wrap gap-2">
            {review.review_status !== "approved" && <Button type="button" size="sm" disabled={busy || !checked || (authorizeSchema && (!postingDate || (job.work_arrangement !== "Remote" && !city.trim())))} onClick={() => perform("approve")}>Approve job</Button>}
            {review.review_status !== "rejected" && <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => perform("reject")}>Reject job</Button>}
            {review.review_status === "approved" && <Button type="button" size="sm" disabled={busy || !checked} onClick={() => perform("publish")}>Publish approved job</Button>}
          </div>
        </>}
      </div>
    </details>
  );
}
