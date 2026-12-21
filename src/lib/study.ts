import {
  DEFAULT_ARTICLE_AUTHOR,
  DEFAULT_CERTIFICATES_LABEL,
  DEFAULT_CERTIFICATES_VISIBLE,
  DEFAULT_JOBS_LABEL,
  DEFAULT_SITE_TAGLINE,
} from "./siteConfig";

export const studyLevels = ["university", "scheme", "course", "branch", "semester", "subject"] as const;
export type StudyLevel = typeof studyLevels[number];
export type StudyFilter = Partial<Record<StudyLevel, string>>;

export const studyCategories = [
  ["notes", "Notes"],
  ["pyq", "Previous Year Question Papers"],
  ["syllabus", "Syllabus"],
  ["textbooks", "Textbooks"],
  ["important", "Important Questions"],
  ["revision", "Revision Notes"],
  ["other", "Other"],
] as const;

export type CategoryKind = typeof studyCategories[number][0];
export const studySlug = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export interface StudyTrack {
  curriculum_id: string;
  university_id?: string;
  semester_id?: string;
  university_slug: string;
  university_name: string;
  scheme_slug: string;
  scheme_name: string;
  course_slug: string;
  course_name: string;
  branch_slug: string;
  branch_name: string;
  semester_number: number;
  subject_id: string;
  subject_name: string;
  subject_slug: string;
  subject_code: string;
  subject_description: string;
  module_count: number;
  resource_count: number;
}

export interface StudyOption { value: string; label: string }

export interface ResourceCardData {
  id: string;
  slug: string;
  title: string;
  description: string;
  category_name: string | null;
  category_kind: CategoryKind | null;
  subject_id: string | null;
  subject_code: string | null;
  subject_name: string | null;
  university_name: string | null;
  scheme_name: string | null;
  course_name: string | null;
  branch_name: string | null;
  semester_number: number | null;
  module_number: number | null;
  module_name: string | null;
  exam_session: string | null;
  external_url: string | null;
  is_featured: boolean;
  published_at: string;
  view_count: number;
}

export interface StudyResource extends ResourceCardData {
  university_slug: string | null;
  scheme_slug: string | null;
  course_slug: string | null;
  branch_slug: string | null;
  subject_slug: string | null;
  content: string;
  tags: string[];
  author: string | null;
  academic_year: string | null;
  seo_title: string | null;
  seo_description: string | null;
  og_image: string | null;
  canonical_url: string | null;
  allow_index: boolean;
  updated_at: string;
}

export interface StudySettings {
  notes_heading: string;
  notes_intro: string;
  notes_index_enabled: boolean;
  ads_enabled: boolean;
  footer_tagline?: string;
  jobs_label?: string;
  certificates_badge_label?: string;
  certificates_visible?: boolean;
  default_author?: string;
}

export const defaultStudySettings: StudySettings = {
  notes_heading: "Study Resources",
  notes_intro: "Find course notes, previous question papers, textbooks, and other study resources by university, branch, and semester.",
  notes_index_enabled: true,
  ads_enabled: true,
  footer_tagline: DEFAULT_SITE_TAGLINE,
  jobs_label: DEFAULT_JOBS_LABEL,
  certificates_badge_label: DEFAULT_CERTIFICATES_LABEL,
  certificates_visible: DEFAULT_CERTIFICATES_VISIBLE,
  default_author: DEFAULT_ARTICLE_AUTHOR,
};

export const publicResourceColumns = "id,slug,title,description,category_name,category_kind,subject_id,subject_code,subject_name,university_name,scheme_name,course_name,branch_name,semester_number,module_number,module_name,exam_session,external_url,is_featured,published_at,view_count";
export const studyPageSize = 12;
export const publicStudyStaleTime = 45_000;

export function resourcePath(slug: string) {
  return `/notes/resource/${encodeURIComponent(slug)}/`;
}

export function parseStudyPath(pathname: string): StudyFilter | null {
  const [, root, university, scheme, ...tail] = pathname.replace(/\/+$/, "").split("/");
  if (root !== "notes" || university === "resource") return null;
  if (!university) return {};
  if (!studySlug.test(university) || (scheme && !studySlug.test(scheme))) return null;
  if (!scheme) return { university };
  const scoped: StudyFilter = { university, scheme };
  if (!tail.length) return scoped;
  const explicit = tail[0] === "course";
  const [course, branch, semester, subject, extra] = explicit ? tail.slice(1) : ["btech", ...tail];
  if (extra !== undefined || !course || !studySlug.test(course) || (branch && !studySlug.test(branch))
    || (subject && !studySlug.test(subject)) || (semester && !/^s(?:[1-9]|1[0-6])$/.test(semester))) return null;
  if (explicit && tail.length === 2) return { ...scoped, course };
  if (!branch || !semester) return null;
  return { ...scoped, course, branch, semester: semester.slice(1), ...(subject ? { subject } : {}) };
}

export function studyPath(filters: StudyFilter, search = "", kind = "", module?: number) {
  const { university, scheme, course, branch, semester, subject } = filters;
  const parts = ["notes"];
  const params = new URLSearchParams();
  if (university) parts.push(university);
  if (scheme) parts.push(scheme);
  if (course && (!branch || !semester || course !== "btech")) parts.push("course", course);
  if (branch && semester) parts.push(branch, `s${semester}`);
  else if (branch) params.set("branch", branch);
  if (subject) parts.push(subject);
  if (search) params.set("search", search);
  if (kind) params.set("kind", kind);
  if (module) params.set("module", String(module));
  return `/${parts.join("/")}/${params.size ? `?${params}` : ""}`;
}

export function normalizeStudySearch(value: string) {
  return value.slice(0, 120).trim().replace(/\s+/g, " ");
}

export function readStudyBrowse(pathFilters: StudyFilter, params: URLSearchParams) {
  const branch = params.get("branch");
  const filters = { ...pathFilters, ...(pathFilters.course && !pathFilters.semester && branch && studySlug.test(branch) ? { branch } : {}) };
  const kind = studyCategories.find(([key]) => key === params.get("kind"))?.[0];
  const module = params.get("module");
  return { filters, search: normalizeStudySearch(params.get("search") ?? ""), kind, module: /^(?:[1-9]|[12][0-9]|30)$/.test(module ?? "") ? Number(module) : undefined };
}

export function trackFilters(track: Pick<StudyResource, "university_slug" | "scheme_slug" | "course_slug" | "branch_slug" | "semester_number" | "subject_slug">): StudyFilter {
  return {
    university: track.university_slug ?? undefined,
    scheme: track.scheme_slug ?? undefined,
    course: track.course_slug ?? undefined,
    branch: track.branch_slug ?? undefined,
    semester: track.semester_number?.toString(),
    subject: track.subject_slug ?? undefined,
  };
}

export function studyCrumbs(track: Partial<Pick<ResourceCardData, "university_name" | "scheme_name" | "course_name" | "branch_name" | "semester_number" | "subject_name">>, filters: StudyFilter) {
  const labels: Partial<Record<StudyLevel, string | null>> = {
    university: track.university_name,
    scheme: track.scheme_name,
    course: track.course_name,
    branch: track.branch_name,
    semester: track.semester_number ? `S${track.semester_number}` : undefined,
    subject: track.subject_name,
  };
  const parent: StudyFilter = {};
  const crumbs = [{ label: "Notes", path: "/notes/" }];
  for (const level of studyLevels) {
    const value = filters[level];
    const label = labels[level];
    if (!value || !label) break;
    parent[level] = value;
    crumbs.push({ label, path: studyPath(parent) });
  }
  return crumbs;
}

export function formatFileSize(bytes: number | null) {
  if (bytes == null) return "—";
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(1, Math.ceil(bytes / 1024))} KB`;
}

export function studyResourceMeta(resource: StudyResource) {
  return {
    title: resource.seo_title || resource.title.slice(0, 100),
    description: resource.seo_description || resource.description?.slice(0, 320) || resource.title,
    path: resource.canonical_url || resourcePath(resource.slug),
    image: resource.og_image || undefined,
  };
}
