import { cmsBuckets, detectMediaType, imageBytesLimit, type CmsBucket } from "../../supabase/functions/_shared/mediaValidation";
import type { CmsRole } from "@/lib/cmsAccess";
import { sanitizeArticleContent } from "@/lib/sanitize";
import { supabase } from "@/lib/supabase";
import { requireData, requireRpcData } from "@/lib/studyApi";
import type { CategoryKind, StudyTrack } from "@/lib/study";
import type { TablesInsert, TablesUpdate } from "@/types/database.generated";

export { cmsBuckets };
export type { CmsBucket };
export type NoteStatus = "draft" | "published" | "archived";
export type NoteAction = "publish" | "unpublish" | "archive" | "delete" | "review";
export type NoteSort = "updated_at" | "created_at" | "title" | "download_count" | "view_count";
export const bucketNames: Record<CmsBucket, string> = {
  "blog-images": "Article images",
  "certificate-images": "Certificate images",
  "company-logos": "Company logos",
};

export interface CmsNote {
  id: string;
  title: string;
  slug: string;
  description: string;
  content: string;
  tags: string[];
  subject_id: string;
  primary_curriculum_id: string;
  module_id: string | null;
  category_id: string;
  external_url: string | null;
  author: string;
  source: string;
  distribution_rights: string;
  academic_year: string;
  exam_session: string;
  seo_title: string;
  seo_description: string;
  og_image: string;
  canonical_url: string;
  allow_index: boolean;
  status: NoteStatus;
  is_featured: boolean;
  published_at: string | null;
  updated_at: string;
  review_requested_at: string | null;
}

export interface NoteRow {
  id: string;
  title: string;
  slug: string;
  university_name: string;
  scheme_name: string;
  branch_name: string;
  semester_number: number;
  subject_code: string;
  category_name: string;
  module_number: number | null;
  external_url: string | null;
  status: NoteStatus;
  view_count: number;
  download_count: number;
  created_at: string;
  updated_at: string;
  published_at: string | null;
  review_requested_at: string | null;
}

export interface MediaFile {
  id: string;
  bucket: CmsBucket;
  path: string;
  name: string;
  mime_type: string;
  size: number;
  removal_pending: boolean;
  created_at: string;
}

export interface CategoryRecord { id: string; name: string; slug: string; kind: CategoryKind }

export type AcademicTable = "universities" | "schemes" | "courses" | "branches" | "semesters" | "subjects" | "modules" | "note_categories" | "curriculum_subjects";
export interface AcademicRecord {
  id: string;
  name?: string;
  slug?: string;
  abbreviation?: string;
  code?: string;
  description?: string;
  number?: number;
  kind?: string;
  university_id?: string;
  scheme_id?: string;
  course_id?: string;
  branch_id?: string;
  semester_id?: string;
  subject_id?: string;
}

export interface CmsMetrics {
  notes: number; published: number; scheduled: number; drafts: number; archived: number; reviews: number; downloads: number;
  articles?: number; jobs?: number; internships?: number; certificates?: number; unread_messages?: number;
}

export interface CmsActivity {
  id: string; actor_id: string | null; entity: string; entity_id: string; action: string; label: string | null; created_at: string;
  metadata: { operation?: string; previous_status?: string; status?: string; changed_fields?: string[] };
}

export const cmsPageSize = 25;
export const cmsCategoryKey = ["cms-note-categories"] as const;

export function cmsDate(date: string | null) {
  return date ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(date)) : "—";
}

export function cmsSlug(text: string) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 120).replace(/-$/, "");
}

function filterPattern(search: string) {
  return `%${search.trim().slice(0, 160).replace(/[\\%_]/g, "\\$&")}%`;
}

export async function listCmsNotes(options: {
  page: number; search: string; status: string; category: string; sort: NoteSort; asc: boolean; signal: AbortSignal;
}) {
  let query = supabase.from("cms_notes_with_context").select("*", { count: "exact" });
  if (options.search) {
    const pattern = JSON.stringify(filterPattern(options.search));
    query = query.or(`title.ilike.${pattern},subject_code.ilike.${pattern},description.ilike.${pattern},branch_name.ilike.${pattern}`);
  }
  if (options.status === "review") query = query.eq("status", "draft").not("review_requested_at", "is", null);
  else if (options.status) query = query.eq("status", options.status);
  if (options.category) query = query.eq("category_id", options.category);
  const start = options.page * cmsPageSize;
  const result = await query.order(options.sort, { ascending: options.asc }).order("id").range(start, start + cmsPageSize - 1)
    .abortSignal(options.signal).returns<NoteRow[]>();
  return { rows: requireData(result), count: result.count ?? 0 };
}

export async function getCmsNote(id: string, signal: AbortSignal) {
  const columns = "id,title,slug,description,content,tags,subject_id,primary_curriculum_id,module_id,category_id,external_url,author,source,distribution_rights,academic_year,exam_session,seo_title,seo_description,og_image,canonical_url,allow_index,status,is_featured,published_at,updated_at,review_requested_at";
  const [note, locations] = await Promise.all([
    supabase.from("notes").select(columns).eq("id", id).abortSignal(signal).single<CmsNote>(),
    supabase.from("note_curricula").select("curriculum_subject_id").eq("note_id", id).abortSignal(signal).returns<{ curriculum_subject_id: string }[]>(),
  ]);
  return { note: requireData(note), placements: requireData(locations).map((item) => item.curriculum_subject_id) };
}

export async function saveCmsNote(note: Partial<CmsNote>, placements: string[], expected?: string) {
  return requireRpcData<string>(await supabase.rpc("cms_save_note", {
    p_note: { ...note, content: sanitizeArticleContent(note.content) },
    p_curricula: placements,
    p_expected: expected || null,
  }));
}

export async function changeNoteStatus(ids: string[], action: NoteAction) {
  return requireRpcData<string[]>(await supabase.rpc("cms_note_action", { p_ids: ids, p_action: action }));
}

export async function listNoteCategories() {
  return requireData(await supabase.from("note_categories").select("id,name,slug,kind").order("name").returns<CategoryRecord[]>());
}

export async function getCurriculum(id: string) {
  return requireData(await supabase.from("study_catalog").select("*").eq("curriculum_id", id).single<StudyTrack>());
}

export async function getSubjectCurricula(subject: string) {
  return requireData(await supabase.from("study_catalog").select("*").eq("subject_id", subject)
    .order("scheme_name").order("branch_name").order("semester_number").order("curriculum_id").returns<StudyTrack[]>());
}

export async function listAcademic(table: AcademicTable, parent?: { field: string; id: string }, page = 0, search = "") {
  let query = supabase.from(table).select("*");
  if (parent?.id) query = query.filter(parent.field, "eq", parent.id);
  if (search && !["semesters", "curriculum_subjects"].includes(table)) query = query.ilike("name", filterPattern(search));
  const sort = ["semesters", "modules"].includes(table) ? "number" : table === "curriculum_subjects" ? "id" : "name";
  return requireData(await query.order(sort).order("id").range(page * cmsPageSize, (page + 1) * cmsPageSize).returns<AcademicRecord[]>());
}

export async function getAcademicParents(table: AcademicTable) {
  const options: Array<{ id: string; label: string }> = [];
  const batch = 250;
  for (let offset = 0; ; offset += batch) {
    const result = requireRpcData<Array<{ id: string; label: string }>>(await supabase.rpc(
      "cms_academic_options", { p_table: table },
    ).order("label").order("id").range(offset, offset + batch - 1));
    options.push(...result);
    if (result.length < batch) return options;
  }
}

export async function saveAcademic(table: AcademicTable, data: Partial<AcademicRecord>, id?: string) {
  const query = supabase.from(table);
  const mutation = id ? query.update<TablesUpdate<AcademicTable>>(data).eq("id", id)
    : query.insert<TablesInsert<AcademicTable>>(data as TablesInsert<AcademicTable>);
  requireData(await mutation.select("id").single());
}

export async function deleteAcademic(table: AcademicTable, id: string) {
  requireData(await supabase.from(table).delete().eq("id", id).select("id").single());
}

export async function getCmsMetrics(role: CmsRole) {
  const metrics = requireRpcData<CmsMetrics>(await supabase.rpc("cms_dashboard"));
  const fields: Array<keyof CmsMetrics> = ["notes", "published", "scheduled", "drafts", "archived", "reviews", "downloads"];
  if (role !== "contributor") fields.push("articles", "jobs", "internships", "certificates");
  if (role === "super_admin") fields.push("unread_messages");
  if (!metrics || fields.some((field) => !Number.isSafeInteger(metrics[field]) || metrics[field] < 0)) {
    throw new Error("The dashboard returned incomplete statistics.");
  }
  return metrics;
}

export async function listActivity(page: number) {
  const start = page * cmsPageSize;
  return requireData(await supabase.from("admin_activity_logs").select("*").order("created_at", { ascending: false }).order("id")
    .range(start, start + cmsPageSize).returns<CmsActivity[]>());
}

export async function listMedia(page: number, search: string, bucket: CmsBucket | "") {
  let query = supabase.from("media_files").select("*").in("bucket", cmsBuckets);
  if (search) query = query.ilike("name", filterPattern(search));
  if (bucket) query = query.eq("bucket", bucket);
  const start = page * cmsPageSize;
  return requireData(await query.order("created_at", { ascending: false }).order("id").range(start, start + cmsPageSize).returns<MediaFile[]>());
}

export function publicMediaUrl(asset: Pick<MediaFile, "bucket" | "path">) {
  return supabase.storage.from(asset.bucket).getPublicUrl(asset.path).data.publicUrl;
}

async function mediaRequest(params: Record<string, string>) {
  const { session } = requireData(await supabase.auth.getSession());
  if (!session) throw new Error("Sign in again to manage media.");
  const path = `${import.meta.env.VITE_SUPABASE_URL.replace(/\/+$/, "")}/functions/v1/cms-media?${new URLSearchParams(params)}`;
  return { path, headers: { Authorization: `Bearer ${session.access_token}`, apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } };
}

export async function uploadMedia(file: File, bucket: CmsBucket, onProgress: (progress: number) => void) {
  if (file.size > imageBytesLimit) throw new Error("Choose an image up to 5 MB.");
  const info = detectMediaType(new Uint8Array(await file.slice(0, 16).arrayBuffer()));
  if (!info) throw new Error("Choose a JPEG, PNG, WebP, or GIF image.");
  const request = await mediaRequest({ bucket, name: file.name });
  return new Promise<MediaFile>((resolve, reject) => {
    const upload = new XMLHttpRequest();
    upload.open("POST", request.path);
    upload.responseType = "json";
    upload.timeout = 120_000;
    Object.entries(request.headers).forEach(([key, value]) => upload.setRequestHeader(key, value));
    upload.setRequestHeader("Content-Type", "application/octet-stream");
    upload.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.min(99, Math.round(event.loaded / event.total * 100)));
    };
    upload.onload = () => {
      if (upload.status === 201 && upload.response?.id) {
        onProgress(100);
        resolve(upload.response);
      } else reject(new Error(upload.response?.message || "Upload failed. Check the file and try again."));
    };
    upload.onerror = () => reject(new Error("The upload connection was interrupted."));
    upload.ontimeout = () => reject(new Error("The upload timed out."));
    upload.send(file);
  });
}

export async function deleteMedia(id: string) {
  const { path, headers } = await mediaRequest({ id });
  const response = await fetch(path, { method: "DELETE", headers });
  if (!response.ok) throw new Error((await response.json().catch(() => null))?.message || "Could not remove the upload.");
}
