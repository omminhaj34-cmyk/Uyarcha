import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/lib/supabase";
import {
  defaultStudySettings, publicResourceColumns, publicStudyStaleTime, studyPageSize,
  type CategoryKind, type ResourceCardData, type StudyFilter, type StudyOption, type StudyResource, type StudySettings, type StudyTrack,
} from "@/lib/study";

export const studySettingsKey = ["study-site-settings"] as const;
export const currentStudyScopeKey = (filters: StudyFilter) => ["study-scope", filters] as const;

export function requireData<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function requireRpcData<T>(result: { data: unknown; error: { message: string } | null }): T {
  return requireData(result) as T;
}

const baseStudySettingsColumns = "notes_heading,notes_intro,notes_index_enabled,ads_enabled";
const extendedStudySettingsColumns =
  `${baseStudySettingsColumns},footer_tagline,jobs_label,certificates_badge_label,certificates_visible,default_author`;

export async function getStudySettings(): Promise<StudySettings> {
  const result = await supabase
    .from("site_settings")
    .select(extendedStudySettingsColumns)
    .eq("id", 1)
    .maybeSingle<Partial<StudySettings>>();

  if (result.error?.code === "PGRST205" || result.error?.code === "42P01") {
    return defaultStudySettings;
  }

  if (
    result.error?.code === "42703" ||
    result.error?.code === "PGRST204" ||
    /footer_tagline|jobs_label|certificates_badge_label|certificates_visible|default_author/i.test(result.error?.message ?? "")
  ) {
    const legacy = await supabase
      .from("site_settings")
      .select(baseStudySettingsColumns)
      .eq("id", 1)
      .maybeSingle<Partial<StudySettings>>();
    if (legacy.error?.code === "PGRST205" || legacy.error?.code === "42P01") return defaultStudySettings;
    return { ...defaultStudySettings, ...(requireData(legacy) ?? {}) };
  }

  return { ...defaultStudySettings, ...(requireData(result) ?? {}) };
}

export async function getStudyScope(filters: StudyFilter, signal?: AbortSignal) {
  const query = supabase.rpc("study_matches", { p_filters: filters }).limit(1);
  if (signal) query.abortSignal(signal);
  return requireData(await query.maybeSingle<StudyTrack>());
}

export async function getStudyOptions(filters: StudyFilter, level: keyof StudyFilter, signal?: AbortSignal) {
  const query = supabase.rpc("study_options", { p_level: level, p_filters: filters });
  if (signal) query.abortSignal(signal);
  return requireRpcData<StudyOption[]>(await query);
}

export async function getStudyResources(filters: StudyFilter, search: string, kind: CategoryKind | undefined,
  module: number | undefined, page: number, signal: AbortSignal) {
  return requireRpcData<ResourceCardData[]>(await supabase.rpc("study_resource_page", {
    p_filters: filters, p_query: search, p_kind: kind ?? "", p_module: module ?? null,
    p_offset: page * studyPageSize, p_limit: studyPageSize + 1,
  }).select(publicResourceColumns).abortSignal(signal));
}

export async function getStudyModules(subject: string, signal?: AbortSignal) {
  const query = supabase.from("modules").select("id,number,name").eq("subject_id", subject).order("number");
  if (signal) query.abortSignal(signal);
  return requireData(await query);
}

export function useStudyModules(subject?: string) {
  return useQuery({ queryKey: ["study-modules", subject], queryFn: ({ signal }) => getStudyModules(subject, signal),
    enabled: Boolean(subject), staleTime: publicStudyStaleTime, retry: false });
}

export function useStudySettings() {
  return useQuery({
    queryKey: studySettingsKey,
    queryFn: getStudySettings,
    staleTime: publicStudyStaleTime,
    retry: false,
  });
}

export async function getRelatedStudyResources(subject: string, exclude: string, signal: AbortSignal) {
  return requireData(await supabase.from("public_notes").select(publicResourceColumns)
    .eq("subject_id", subject).neq("id", exclude).order("published_at", { ascending: false }).order("id")
    .limit(3).abortSignal(signal).returns<ResourceCardData[]>());
}

export async function getStudyResource(slug: string, signal: AbortSignal) {
  return requireData(await supabase.from("public_notes").select("*").eq("slug", slug)
    .abortSignal(signal).maybeSingle<StudyResource>());
}
