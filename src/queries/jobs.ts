import { supabase } from "@/lib/supabase";
import type { Job } from "@/types/job";
import { isCurrentJob } from "@/lib/jobPages";

/**
 * Fetch published jobs for public /jobs page
 */
export async function getPublishedJobs({ signal, strict = false }: { signal?: AbortSignal; strict?: boolean } = {}): Promise<Job[]> {
  try {
    const query = supabase
      .from("jobs")
      .select("*")
      .eq("status", "published")
      .or(`published_at.is.null,published_at.lte.${new Date().toISOString()}`)
      .order("published_at", { ascending: false, nullsFirst: false });
    if (signal) query.abortSignal(signal);
    const { data, error } = await query;

    if (error) {
      // If table doesn't exist yet, return empty list without crashing
      if (error.code === "PGRST205" || error.message?.includes("does not exist")) {
        console.warn("Jobs table does not exist in Supabase yet. Please run migration.");
        return [];
      }
      throw error;
    }

    return ((data as Job[]) || []).filter((job) => isCurrentJob(job));
  } catch (err: any) {
    if (strict) throw new Error(err.message);
    console.error("Error fetching published jobs:", err);
    return [];
  }
}

export async function getPublishedJob(id: string, signal: AbortSignal): Promise<Job | null> {
  const { data, error } = await supabase.from("jobs").select("*").eq("id", id)
    .eq("status", "published").abortSignal(signal).maybeSingle();
  if (error) throw error;
  const job = data as Job | null;
  return job && isCurrentJob(job) ? job : null;
}

/**
 * Fetch all jobs for Admin Dashboard
 */
export async function getAllAdminJobs(): Promise<Job[]> {
  try {
    const { data, error } = await supabase
      .from("jobs")
      .select("*")
      .order("created_at", { ascending: false });

    if (error) {
      if (error.code === "PGRST205" || error.message?.includes("does not exist")) {
        console.warn("Jobs table does not exist in Supabase yet. Please run migration.");
        return [];
      }
      throw error;
    }

    return (data as Job[]) || [];
  } catch (err: any) {
    console.error("Error fetching admin jobs:", err);
    throw err;
  }
}
