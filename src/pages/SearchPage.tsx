import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, SearchX } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import GlobalSearchBox, { SearchHighlight } from "@/components/GlobalSearchBox";
import Layout from "@/components/Layout";
import Seo from "@/components/Seo";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  normalizeSearchQuery, RESULT_TYPE_LABELS, searchHref, searchPage, searchResultHref, searchResultKey, searchType,
  SEARCH_CATEGORIES, SEARCH_MIN_LENGTH, SEARCH_PAGE_SIZE, type GlobalSearchResult, type SearchType,
} from "@/lib/globalSearch";
import { getGlobalSearch } from "@/lib/globalSearchApi";

function SearchCard({ item, query, type, position }: { item: GlobalSearchResult; query: string; type: SearchType; position: number }) {
  const details = [...new Set(item.details.filter(Boolean))];
  return (
    <article className="flex min-w-0 flex-col gap-3 rounded-xl border border-border bg-card p-5 shadow-sm">
      <Badge variant="outline" className="w-fit border-accent/30 bg-accent/10 text-foreground">{RESULT_TYPE_LABELS[item.type]}</Badge>
      <h2 className="font-display text-lg font-bold leading-snug [overflow-wrap:anywhere]">
        <Link reloadDocument to={searchResultHref(item)} aria-label={item.title}
          className="group inline-flex items-baseline gap-2 underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
          onClick={() => trackAnalyticsEvent("global_search_result_click", {
            source: "results", search_category: type, result_type: item.type, result_position: position,
          })}>
          <span><SearchHighlight text={item.title} query={query} /></span>
          <ArrowUpRight size={14} aria-hidden="true" className="shrink-0 text-muted-foreground group-hover:text-foreground" />
        </Link>
      </h2>
      {details.length > 0 && <p className="flex flex-wrap gap-x-2 gap-y-1 text-xs font-medium text-muted-foreground [overflow-wrap:anywhere]">
        {details.map((detail, index) => (
          <span key={detail}>{index > 0 && <span aria-hidden="true" className="mr-2">·</span>}<SearchHighlight text={detail} query={query} /></span>
        ))}
      </p>}
      {item.description && (
        <p className="line-clamp-4 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          <SearchHighlight text={item.description} query={query} />
        </p>
      )}
    </article>
  );
}

export default function SearchPage() {
  const [params] = useSearchParams();
  const query = normalizeSearchQuery(params.get("q"));
  const type = searchType(params.get("type"));
  const page = searchPage(params.get("page"));
  const canSearch = query.length >= SEARCH_MIN_LENGTH;
  const trackedQuery = useRef("");
  const result = useQuery({
    queryKey: ["global-search", query, type, page],
    queryFn: ({ signal }) => getGlobalSearch(query, type, { page, signal }),
    enabled: canSearch,
    retry: false,
    staleTime: 15_000,
  });
  const counts = result.data?.counts;
  const count = counts?.[type] ?? 0;
  const items = result.data?.items ?? [];
  const firstIndex = (page - 1) * SEARCH_PAGE_SIZE;

  useEffect(() => {
    if (!canSearch) {
      trackedQuery.current = "";
      return;
    }
    if (trackedQuery.current === query) return;
    trackedQuery.current = query;
    trackAnalyticsEvent("global_search", { search_category: type });
  }, [query, canSearch, type]);

  return (
    <Layout>
      <Seo title="Search Uyarcha" description="Search Uyarcha articles, jobs, certificates, and study resources." path="/search/" noIndex />
      <div className="container max-w-6xl space-y-5 py-8 sm:py-11">
        <header className="space-y-4">
          <h1 className="font-display text-3xl font-bold tracking-tight sm:text-4xl">Search Uyarcha</h1>
          <div className="max-w-2xl"><GlobalSearchBox key={query} initialQuery={query} type={type} source="results" /></div>
        </header>
        {canSearch && (
          <section aria-label="Search results" className="space-y-4">
            <nav aria-label="Search result categories" className="flex flex-wrap gap-1.5 border-b border-border pb-3">
              {SEARCH_CATEGORIES.map(({ value, label }) => (
                <Link key={value} to={searchHref(query, value)}
                  aria-current={value === type ? "page" : undefined}
                  className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-3 ${value === type ? "bg-accent/20 text-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground"}`}
                  onClick={() => { if (value !== type) trackAnalyticsEvent("global_search_category", { source: "results", search_category: value }); }}>
                  {label}
                  {counts && <span className="rounded-full bg-card px-1.5 py-0.5 text-xs tabular-nums">{counts[value].toLocaleString()}</span>}
                </Link>
              ))}
            </nav>
            <p aria-live="polite" className="break-words text-sm text-muted-foreground">
              {result.isPending || result.isError ? "Search results" : (
                <><span className="font-semibold text-foreground">{count.toLocaleString()} {count === 1 ? "result" : "results"}</span>
                  {type !== "all" && counts && ` of ${counts.all.toLocaleString()}`}</>
              )} for “{query}”
            </p>
            {result.isPending ? (
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading search results">
                {Array.from({ length: 6 }, (_, index) => (
                  <div key={index} aria-hidden="true" className="animate-pulse space-y-3 rounded-xl border border-border bg-card p-5">
                    <div className="h-5 w-20 rounded bg-muted" />
                    <div className="h-6 w-4/5 rounded bg-muted" />
                    <div className="h-3 rounded bg-muted" />
                    <div className="h-3 w-3/4 rounded bg-muted" />
                  </div>
                ))}
              </div>
            ) : result.isError ? (
              <div role="alert" className="rounded-xl border border-border bg-card p-6">
                <h2 className="font-semibold">Search is temporarily unavailable</h2>
                <Button type="button" variant="outline" className="mt-3" onClick={() => void result.refetch()}>Try again</Button>
              </div>
            ) : !items.length ? (
              <div className="space-y-2 rounded-xl border border-dashed border-border bg-card p-6 text-center">
                <SearchX className="mx-auto size-6 text-muted-foreground" aria-hidden="true" />
                <h2 className="font-semibold">
                  {type === "notes" && !result.data.notes_available ? "Notes search is unavailable" : count ? "This results page is unavailable" : "No matching results"}
                </h2>
                {count ? (
                  <Button variant="link" asChild><Link to={searchHref(query, type)}>Back to the first page</Link></Button>
                ) : type !== "all" && counts.all > 0 ? (
                  <Button variant="link" asChild><Link to={searchHref(query, "all")} onClick={() => trackAnalyticsEvent("global_search_category", { source: "results", search_category: "all" })}>View all categories</Link></Button>
                ) : <p className="text-sm text-muted-foreground">Try a different keyword.</p>}
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {items.map((item, index) => <SearchCard key={searchResultKey(item)} item={item} query={query} type={type} position={firstIndex + index + 1} />)}
                </div>
                {(page > 1 || count > SEARCH_PAGE_SIZE) && (
                  <nav aria-label="Search results pages" className="flex flex-wrap items-center justify-between gap-3 pt-2 text-sm">
                    <span className="text-muted-foreground">Showing {firstIndex + 1}–{firstIndex + items.length} of {count.toLocaleString()}</span>
                    <div className="flex gap-2">
                      {page > 1 && <Button variant="outline" asChild><Link to={searchHref(query, type, page - 1)}>Previous</Link></Button>}
                      {firstIndex + SEARCH_PAGE_SIZE < count && <Button variant="outline" asChild><Link to={searchHref(query, type, page + 1)}>Next</Link></Button>}
                    </div>
                  </nav>
                )}
              </>
            )}
          </section>
        )}
        {!canSearch && <p className="text-sm text-muted-foreground">Enter at least two characters to search.</p>}
      </div>
    </Layout>
  );
}
