import { trackAnalyticsEvent } from "@/lib/analytics";
import { supabase } from "@/lib/supabase";

type PortalEvent = "note_view" | "note_search" | "subject_view" | "job_apply_click" | "certificate_click" | "resource_share";

export function trackPortalEvent(event: PortalEvent, parameters: Record<string, string | number> = {}, targetId?: string) {
  if (typeof window === "undefined") return;
  trackAnalyticsEvent(event, parameters);
  if (!targetId || event === "note_search") return;
  void supabase.rpc("record_study_event", { p_event: event, p_target: targetId }).then(({ error }) => {
    if (error && import.meta.env.DEV) console.warn("Portal event could not be recorded", error.code);
  });
}
