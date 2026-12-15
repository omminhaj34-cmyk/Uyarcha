import type { Json } from "@/types/database.generated";
import type { Job } from "@/types/job";
import { supabase } from "@/lib/supabase";

export type JobReview = {
  job_id: string;
  source_provider: "greenhouse" | "lever";
  source_board: string;
  external_job_id: string;
  review_status: "pending" | "approved" | "rejected";
  link_state: "verified" | "invalid" | "closed" | "unverified";
  verified_at: string | null;
  ai_classification: { category?: string; experience?: string; fresher_eligibility?: string; reasons?: string[] };
};
export type Prospect = { title: string; company_name: string; location: string; application_url: string };
export type Collection = {
  candidates: Prospect[];
  discovered: number;
  duplicates: number;
  errors: string[];
  collected_at: string;
};
export type DraftOutcome = { state: "saved" | "duplicate" | "invalid" | "closed" | "unverified"; message?: string; flagged?: boolean };
export type LinkOutcome = { state: "verified" | "invalid" | "closed" | "unverified"; message: string };

const configuredUrl = import.meta.env.VITE_LAYA_API_URL?.trim().replace(/\/+$/, "");
const engineUrl = configuredUrl || (import.meta.env.DEV ? "/api/job-automation" : "");

export async function runJobEngine<T>(path: string, body?: Prospect) {
  if (!engineUrl) throw new Error("The Laya engine URL is unset in this environment.");
  if (configuredUrl && !/^https:\/\//i.test(configuredUrl)) throw new Error("Use an HTTPS URL for the Laya engine.");
  const { data, error } = await supabase.auth.getSession();
  if (error || !data.session) throw new Error("Sign in to the CMS to use job automation.");

  const response = await fetch(engineUrl + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}`, "Content-Type": "application/json" },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(120_000),
    redirect: "error",
    cache: "no-store",
  });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw new Error(typeof result?.detail === "string" ? result.detail : "The Laya engine is unavailable.");
  }
  return result as T;
}

export async function getJobReviews(): Promise<JobReview[]> {
  const { data, error } = await supabase.from("job_automation_reviews")
    .select("job_id,source_provider,source_board,external_job_id,review_status,link_state,verified_at,ai_classification");
  if (error?.code === "PGRST205") return [];
  if (error) throw error;
  return (data ?? []) as JobReview[];
}

export async function reviewJob(job: Job, action: "approve" | "reject" | "publish", posting?: Json) {
  const { error } = await supabase.rpc("cms_job_review_action", {
    p_id: job.id,
    p_action: action,
    p_expected_at: job.updated_at ?? null,
    ...(posting ? { p_posting: posting } : {}),
  });
  if (error) throw error;
}
