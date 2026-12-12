import { supabase } from "@/lib/supabase";
import { requireData, requireRpcData } from "@/lib/studyApi";

export interface RankedItem { id?: string; title: string; count: number }
export interface DailyActivity { date: string; views: number; downloads: number; applies: number; certificates: number }
export interface CmsAnalytics {
  notes: RankedItem[]; subjects: RankedItem[]; jobs: RankedItem[]; certificates: RankedItem[]; timeline: DailyActivity[];
}

type IntegrationState = { state: "integration_required" | "error" };
export type TrafficReport = IntegrationState | {
  state: "ready"; users: number; activeUsers: number; views: number;
  daily: Array<{ date: string; views: number }>; sources: RankedItem[]; pages: RankedItem[];
};
export type AdvertisingReport = IntegrationState | { state: "ready"; impressions: number; revenue: number; currency: string | null };
export interface ExternalReporting { analytics: TrafficReport; ads: AdvertisingReport }

export const externalReportingKey = ["cms-external-analytics"] as const;

export async function getCmsAnalytics() {
  return requireRpcData<CmsAnalytics>(await supabase.rpc("cms_analytics"));
}

export async function getExternalReporting(): Promise<ExternalReporting> {
  const result = await supabase.functions.invoke<ExternalReporting>("cms-analytics", { method: "GET" });
  if (result.error && "context" in result.error && result.error.context instanceof Response && result.error.context.status === 404) {
    return { analytics: { state: "integration_required" }, ads: { state: "integration_required" } };
  }
  return requireData(result);
}
