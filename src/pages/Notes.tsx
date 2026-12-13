import { useEffect, useState } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { BookOpen, Search } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Layout from "@/components/Layout";
import Seo from "@/components/Seo";
import { StudyBreadcrumbs, StudyCardGrid, StudyResourceCard, StudySkeletons } from "@/components/StudyResources";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { searchHref } from "@/lib/globalSearch";
import { trackPortalEvent } from "@/lib/portalAnalytics";
import {
  defaultStudySettings, normalizeStudySearch, parseStudyPath, publicStudyStaleTime, readStudyBrowse, studyCategories, studyCrumbs, studyLevels, studyPageSize, studyPath,
  type ResourceCardData, type StudyFilter, type StudyLevel,
} from "@/lib/study";
import {
  currentStudyScopeKey, getStudyOptions, getStudyResources, getStudyScope, getStudySettings,
  studySettingsKey, useStudyModules,
} from "@/lib/studyApi";
import NotFound from "@/pages/NotFound";

function FilterField({ filters, level, onChange }: { filters: StudyFilter; level: StudyLevel; onChange: (value: string) => void }) {
  const parents = Object.fromEntries(studyLevels.slice(0, studyLevels.indexOf(level)).map((key) => [key, filters[key]]));
  const enabled = Object.values(parents).every(Boolean);
  const choices = useQuery({
    queryKey: ["study-options", level, parents],
    queryFn: ({ signal }) => getStudyOptions(parents, level, signal),
    enabled,
    retry: false,
    staleTime: publicStudyStaleTime,
  });
  return (
    <label className="min-w-0 space-y-1.5 text-sm font-semibold capitalize">
      {level}
      <select
        aria-label={level}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal normal-case focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-60"
        disabled={!enabled || choices.isPending || choices.isError}
        value={filters[level] || ""}
        onChange={(event) => onChange(event.target.value)}
      >
        <option value="">{choices.isError ? "Options unavailable" : enabled && choices.isPending ? "Loading…" : `All ${level === "university" ? "universities" : level + "s"}`}</option>
        {choices.data?.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>
  );
}

function GroupedResources({ notes }: { notes: ResourceCardData[] }) {
  const groups = new Map<string, ResourceCardData[]>();
  for (const note of notes) {
    const label = note.module_number
      ? `Module ${note.module_number}${note.module_name ? ` · ${note.module_name}` : ""}` : note.category_name;
    const entries = groups.get(label) ?? [];
    entries.push(note);
    groups.set(label, entries);
  }
  return <div className="space-y-6">{[...groups].map(([label, entries]) => (
    <section key={label} className="space-y-3">
      {label && <h3 className="font-display text-xl font-bold">{label}</h3>}
      <StudyCardGrid>{entries.map((note) => <StudyResourceCard key={note.id} note={note} />)}</StudyCardGrid>
    </section>
  ))}</div>;
}

function NotesBrowse({ pathFilters }: { pathFilters: StudyFilter }) {
  const { search: urlSearch } = useLocation();
  const navigate = useNavigate();
  const { filters, search, kind, module } = readStudyBrowse(pathFilters, new URLSearchParams(urlSearch));
  const [draftSearch, setDraftSearch] = useState(search);
  const settings = useQuery({ queryKey: studySettingsKey, queryFn: getStudySettings }).data ?? defaultStudySettings;
  const hasScope = Boolean(filters.university);
  const scope = useQuery({
    queryKey: currentStudyScopeKey(filters), queryFn: ({ signal }) => getStudyScope(filters, signal), enabled: hasScope, retry: false,
  });
  const resources = useInfiniteQuery({
    queryKey: ["study-resources", filters, search, kind, module],
    queryFn: ({ pageParam, signal }) => getStudyResources(filters, search, kind, module, pageParam, signal),
    initialPageParam: 0,
    getNextPageParam: (last, _, page) => last.length > studyPageSize ? page + 1 : undefined,
    retry: false,
    staleTime: publicStudyStaleTime,
  });
  const subjectId = filters.subject ? scope.data?.subject_id : undefined;
  const subjectCode = scope.data?.subject_code;
  const modules = useStudyModules(subjectId);
  useEffect(() => { if (subjectId) trackPortalEvent("subject_view", { subject_code: subjectCode }, subjectId); }, [subjectId, subjectCode]);
  useEffect(() => { setDraftSearch(search); }, [search]);
  const normalizedDraft = normalizeStudySearch(draftSearch);
  const nextSearchPath = studyPath(filters, normalizedDraft, kind, module);
  useEffect(() => {
    if (normalizedDraft === search) return;
    const timer = window.setTimeout(() => navigate(nextSearchPath, { replace: true }), 300);
    return () => window.clearTimeout(timer);
  }, [navigate, nextSearchPath, normalizedDraft, search]);
  const searchScope = filters.subject ? "subject" : "portal";
  useEffect(() => { if (search) trackPortalEvent("note_search", { scope: searchScope }); }, [search, searchScope]);

  if (hasScope && scope.isSuccess && !scope.data) return <NotFound />;
  const crumbs = studyCrumbs(scope.data ?? {}, filters);
  const heading = hasScope && scope.data ? crumbs.at(-1).label : settings.notes_heading;
  const description = filters.subject ? scope.data?.subject_description || `Study materials for ${heading}.` : settings.notes_intro;
  const loading = (hasScope && scope.isPending) || resources.isPending;
  const error = scope.isError || resources.isError;
  const items = resources.data?.pages.flatMap((page) => page.slice(0, studyPageSize)) ?? [];
  const notes = [...new Map(items.map((item) => [item.id, item])).values()];

  function changeFilter(level: StudyLevel, value: string) {
    const next = Object.fromEntries(studyLevels.slice(0, studyLevels.indexOf(level)).map((key) => [key, filters[key]]));
    if (value) next[level] = value;
    navigate(studyPath(next, search, kind));
  }

  return (
    <Layout>
      <Seo title={hasScope ? `${heading} Study Resources | Uyarcha` : "Study Resources and KTU Notes | Uyarcha"}
        description={description} path={studyPath(pathFilters)} noIndex={!settings.notes_index_enabled || Boolean(urlSearch)}
        breadcrumbs={crumbs} />
      <div className="border-b border-border bg-accent/5">
        <div className="container max-w-6xl space-y-5 py-8 sm:py-11">
          {hasScope && <StudyBreadcrumbs items={crumbs} />}
          <div>
            <h1 className="font-display text-4xl font-bold leading-tight tracking-tight sm:text-5xl">{heading}</h1>
            <p className="mt-3 max-w-2xl text-base text-muted-foreground sm:text-lg">{description}</p>
          </div>
          <form role="search" className="flex max-w-2xl gap-2" onSubmit={(event) => {
            event.preventDefault();
            navigate(nextSearchPath);
          }}>
            <div className="relative flex-1">
              <Search size={17} className="pointer-events-none absolute left-3 top-3 text-muted-foreground" aria-hidden="true" />
              <Input className="bg-background pl-9" type="search" maxLength={120} aria-label="Search study resources"
                placeholder="Search notes by title, topic, or subject" value={draftSearch} onChange={(event) => setDraftSearch(event.target.value)} />
            </div>
            <Button type="submit">Search</Button>
          </form>
        </div>
      </div>
      <div className="container max-w-6xl space-y-8 py-7 sm:py-9">
        <section aria-label="Academic filters" className="rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
            {studyLevels.map((level) => <FilterField key={level} level={level} filters={filters} onChange={(value) => changeFilter(level, value)} />)}
            <label className="min-w-0 space-y-1.5 text-sm font-semibold">
              Module
              <select aria-label="Module" className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm font-normal disabled:opacity-60"
                value={module ?? ""} disabled={!subjectId || modules.isPending || modules.isError}
                onChange={(event) => navigate(studyPath(filters, search, kind, Number(event.target.value) || undefined))}>
                <option value="">{modules.isError ? "Modules unavailable" : !subjectId ? "Choose a subject" : modules.isPending ? "Loading…" : "All modules"}</option>
                {modules.data?.map((item) => <option key={item.id} value={item.number}>Module {item.number} · {item.name}</option>)}
              </select>
            </label>
          </div>
        </section>
        <section className="space-y-5" aria-label="Study materials">
          <div className="flex flex-wrap items-center gap-2" aria-label="Resource categories">
            {([["", "All"], ...studyCategories] as const).map(([key, label]) => (
              <Button key={key} asChild size="sm" variant={(kind || "") === key ? "default" : "outline"}>
                <Link aria-current={(kind || "") === key || undefined} to={studyPath(filters, search, key, module)}>{label}</Link>
              </Button>
            ))}
            {(hasScope || draftSearch || kind || module) && <Button asChild variant="ghost" size="sm"><Link to="/notes/" onClick={() => setDraftSearch("")}>Clear filters</Link></Button>}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-2xl font-bold">{search ? `Results for “${search}”` : hasScope || kind ? "Study materials" : "All Notes"}</h2>
            {search && <Link reloadDocument className="text-sm font-semibold underline hover:text-accent" to={searchHref(search, "all")}>Search all content</Link>}
          </div>
          {error ? (
            <div role="alert" className="rounded-xl border border-border bg-card p-6">
              <p className="mb-3">Study resources are temporarily unavailable.</p>
              <Button size="sm" variant="outline" onClick={() => scope.isError ? scope.refetch() : resources.refetch()}>Try again</Button>
            </div>
          ) : loading ? <StudySkeletons /> : !notes.length ? (
            <div className="rounded-xl border border-dashed border-border bg-card px-6 py-10 text-center">
              <BookOpen size={25} className="mx-auto mb-3 text-muted-foreground" aria-hidden="true" />
              <p className="font-semibold">{search || kind || module ? "No matching study materials" : "No study resources have been published here yet"}</p>
              {(search || kind || module) && <p className="mt-1 text-sm text-muted-foreground">Try a different keyword or filter.</p>}
            </div>
          ) : filters.subject ? (
            <GroupedResources notes={notes} />
          ) : (
            <StudyCardGrid>
              {notes.map((note) => <StudyResourceCard key={note.id} note={note} />)}
            </StudyCardGrid>
          )}
          {!error && resources.hasNextPage && <Button variant="outline" disabled={resources.isFetchingNextPage} onClick={() => resources.fetchNextPage()}>
            {resources.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>}
        </section>
      </div>
    </Layout>
  );
}

export default function Notes() {
  const { pathname } = useLocation();
  const filters = parseStudyPath(pathname);
  return filters ? <NotesBrowse pathFilters={filters} /> : <NotFound />;
}
