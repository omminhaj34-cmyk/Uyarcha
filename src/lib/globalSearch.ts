import { articlePath, preferredArticleSlugs } from "@/lib/seo";
import { resourcePath } from "@/lib/study";

export const SEARCH_CATEGORIES = [
  { value: "all", label: "All" },
  { value: "articles", label: "Articles" },
  { value: "jobs", label: "Jobs" },
  { value: "certificates", label: "Certificates" },
  { value: "notes", label: "Notes" },
] as const;

export type SearchType = (typeof SEARCH_CATEGORIES)[number]["value"];
export type SearchResultType = Exclude<SearchType, "all">;
export type SearchCounts = Record<SearchType, number>;

export interface GlobalSearchResult {
  id: string;
  type: SearchResultType;
  title: string;
  description: string | null;
  slug: string | null;
  details: Array<string | null>;
}

export interface GlobalSearchResponse {
  items: GlobalSearchResult[];
  counts: SearchCounts;
  notes_available: boolean;
}

export const SEARCH_PLACEHOLDER = "Search jobs, certificates, notes, articles...";
export const SEARCH_MIN_LENGTH = 2;
export const SEARCH_MAX_LENGTH = 120;
export const SEARCH_PAGE_SIZE = 12;

export const RESULT_TYPE_LABELS: Record<SearchResultType, string> = {
  articles: "Article",
  jobs: "Job",
  certificates: "Certificate",
  notes: "Note",
};

export function normalizeSearchQuery(query: string | null) {
  return (query ?? "").slice(0, SEARCH_MAX_LENGTH).trim().replace(/\s+/g, " ");
}

export function searchType(value: string | null): SearchType {
  return SEARCH_CATEGORIES.find((item) => item.value === value)?.value ?? "all";
}

export function searchPage(value: string | null): number {
  const page = Number(value);
  return Number.isSafeInteger(page) && page > 0 && (page - 1) * SEARCH_PAGE_SIZE <= 2_147_483_647 ? page : 1;
}

export function searchHref(query: string, type: SearchType, page = 1) {
  const params = new URLSearchParams({ q: normalizeSearchQuery(query), type });
  if (page > 1) params.set("page", String(page));
  return `/search/?${params}`;
}

export function searchResultKey(result: Pick<GlobalSearchResult, "type" | "id">) {
  return `${result.type}:${result.id}`;
}

export function uniqueSearchResults(items: GlobalSearchResult[], suggestions: boolean) {
  const uniqueItems = [...new Map(items.map((item) => [searchResultKey(item), item])).values()];
  if (!suggestions) return uniqueItems;
  return uniqueItems.filter((item) => {
    const preferredSlug = item.type === "articles" && item.slug ? preferredArticleSlugs[item.slug] : undefined;
    return !preferredSlug || !uniqueItems.some((candidate) =>
      candidate.type === "articles" && candidate.slug === preferredSlug && candidate.title === item.title);
  });
}

export function searchResultHref(result: Pick<GlobalSearchResult, "type" | "id" | "slug">) {
  switch (result.type) {
    case "articles":
      return result.slug ? articlePath(result.slug) : "/blog/";
    case "jobs":
      return `/jobs/#job-${encodeURIComponent(result.id)}`;
    case "certificates":
      return `/certificates/#certificate-${encodeURIComponent(result.id)}`;
    case "notes":
      return result.slug ? resourcePath(result.slug) : "/notes/";
  }
}

export function highlightedParts(text: string, query: string) {
  const words = [...new Set(normalizeSearchQuery(query).split(" ").filter(Boolean))];
  if (!words.length) return [{ text, match: false }];
  words.sort((first, second) => second.length - first.length);
  const escaped = words.map((word) => word.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&"));
  return text.split(new RegExp(`(${escaped.join("|")})`, "giu"))
    .map((value, index) => ({ text: value, match: index % 2 === 1 }));
}
