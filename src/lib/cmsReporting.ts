import { supabase } from "@/lib/supabase";
import {
  requireData,
  requireRpcData,
} from "@/lib/studyApi";

// --------------------------------------------------
// Internal Analytics Types
// --------------------------------------------------

export interface RankedItem {
  id?: string;
  title: string;
  count: number;
}

export interface DailyActivity {
  date: string;
  views: number;
  downloads: number;
  applies: number;
  certificates: number;
}

export interface CmsAnalytics {
  notes: RankedItem[];
  subjects: RankedItem[];
  jobs: RankedItem[];
  certificates: RankedItem[];
  timeline: DailyActivity[];
}

// --------------------------------------------------
// External Analytics Types
// --------------------------------------------------

type IntegrationState = {
  state: "integration_required" | "error";
};

export type TrafficReport =
  | IntegrationState
  | {
      state: "ready";
      users: number;
      activeUsers: number;
      views: number;
      daily: Array<{
        date: string;
        views: number;
      }>;
      sources: RankedItem[];
      pages: RankedItem[];
    };

export type AdvertisingReport =
  | IntegrationState
  | {
      state: "ready";
      impressions: number;
      revenue: number;
      currency: string | null;
    };

export interface ExternalReporting {
  analytics: TrafficReport;
  ads: AdvertisingReport;
}

// --------------------------------------------------
// User-Specific Analytics Query Keys
// --------------------------------------------------

export const externalReportingKey = (
  userId: string,
  role: string
) =>
  [
    "cms-external-analytics",
    userId,
    role,
  ] as const;

export const internalReportingKey = (
  userId: string,
  role: string
) =>
  [
    "cms-analytics",
    userId,
    role,
  ] as const;

// --------------------------------------------------
// Internal CMS Analytics
// --------------------------------------------------

export async function getCmsAnalytics(): Promise<CmsAnalytics> {
  const result = await supabase.rpc("cms_analytics");

  return requireRpcData<CmsAnalytics>(result);
}

// --------------------------------------------------
// External Google Analytics and AdSense
// --------------------------------------------------

export async function getExternalReporting(): Promise<ExternalReporting> {
  const result =
    await supabase.functions.invoke<ExternalReporting>(
      "cms-analytics",
      {
        method: "GET",
      }
    );

  // Gracefully handle an undeployed Edge Function
  // when Supabase exposes the HTTP 404 response.
  if (
    result.error &&
    "context" in result.error &&
    result.error.context instanceof Response &&
    result.error.context.status === 404
  ) {
    return {
      analytics: {
        state: "integration_required",
      },
      ads: {
        state: "integration_required",
      },
    };
  }

  return requireData(result);
}