import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { Eye, FileText, MessageCircle } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import Layout from "@/components/Layout";
import Seo from "@/components/Seo";
import { DriveResourceLink, StudyBreadcrumbs, StudyCardGrid, StudyResourceCard, StudySkeletons } from "@/components/StudyResources";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { trackPortalEvent } from "@/lib/portalAnalytics";
import { safeRichText } from "@/lib/safeRichText";
import { SITE_URL } from "@/lib/seo";
import { publicStudyStaleTime, resourcePath, studyCrumbs, studyLevels, studyResourceMeta, studySlug, trackFilters, type StudyResource } from "@/lib/study";
import { getRelatedStudyResources, getStudyResource, getStudySettings, studySettingsKey } from "@/lib/studyApi";
import NotFound from "@/pages/NotFound";

function NoteContent({ note, retry }: {
  note: StudyResource;
  retry: () => void;
}) {
  const richText = safeRichText(note.content);
  const contentValid = richText.success === true;
  const settings = useQuery({ queryKey: studySettingsKey, queryFn: getStudySettings });
  const related = useQuery({
    queryKey: ["study-related", note.subject_id, note.id],
    queryFn: ({ signal }) => getRelatedStudyResources(note.subject_id, note.id, signal),
    enabled: Boolean(note.subject_id) && contentValid,
    staleTime: publicStudyStaleTime,
    retry: false,
  });
  const { id, category_kind } = note;
  const category = category_kind ? { resource_type: category_kind } : {};
  useEffect(() => {
    if (!contentValid) return;

    trackPortalEvent(
      "note_view",
      category_kind
        ? { resource_type: category_kind }
        : {},
      id
    );
  }, [id, category_kind, contentValid]);

  if (richText.success === false) {
    return (
      <Layout>
        <Seo
          title="Study resource temporarily unavailable | Uyarcha"
          noIndex={true}
        />

        <div className="container max-w-3xl space-y-6 py-12">
          <div
            role="alert"
            className="rounded-xl border border-border bg-card p-6"
          >
            <h1 className="text-2xl font-bold">
              Study resource temporarily unavailable
            </h1>

            <p className="mt-3 text-muted-foreground">
              We couldn't display this study resource.
              Please try again later.
            </p>

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                variant="outline"
                onClick={retry}
              >
                Try again
              </Button>

              <Button asChild variant="outline">
                <Link to="/notes/">
                  Browse study materials
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </Layout>
    );
  }

  const trail = studyCrumbs(note, trackFilters(note));
  const breadcrumbs = [...trail, { label: note.title, path: resourcePath(note.slug) }];
  const share = `https://wa.me/?text=${encodeURIComponent(`${note.title} — ${SITE_URL}${resourcePath(note.slug)}`)}`;
  const details = [note.category_name, note.module_number ? `Module ${note.module_number}` : undefined, note.exam_session, note.academic_year].filter(Boolean);
  const subject = [note.subject_code, note.subject_name].filter(Boolean).join(" · ");
  const subjectPath = trail.length === studyLevels.length + 1 ? trail.at(-1).path : undefined;

  return (
    <Layout>
      <Seo {...studyResourceMeta(note)} breadcrumbs={breadcrumbs} noIndex={!note.allow_index || settings.data?.notes_index_enabled === false}
        resource={{ datePublished: note.published_at, subject: note.subject_name ?? undefined, category: note.category_name ?? undefined, author: note.author ?? undefined }} />
      <div className="container max-w-5xl space-y-8 py-8 sm:py-10">
        <StudyBreadcrumbs items={breadcrumbs} />
        <article className="space-y-6">
          <header className="space-y-4">
            {subject && <p className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
              <FileText size={16} aria-hidden="true" /> {subjectPath ? <Link to={subjectPath} className="hover:text-accent">{subject}</Link> : subject}
            </p>}
            <h1 className="font-display text-4xl font-bold tracking-tight sm:text-5xl">{note.title}</h1>
            {details.length > 0 && <p className="text-sm font-semibold text-muted-foreground">{details.join(" · ")}</p>}
            {note.description && <p className="max-w-3xl text-lg text-muted-foreground">{note.description}</p>}
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-muted-foreground">
              {note.author && <span>By {note.author}</span>}
              <span className="inline-flex items-center gap-1.5"><Eye size={15} aria-hidden="true" /> {note.view_count} views</span>
            </div>
          </header>
          <section aria-label="Resource links" className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4 shadow-sm sm:p-5">
            <DriveResourceLink note={note} source="resource" />
            <Button asChild variant="outline">
              <a href={share} target="_blank" rel="noopener noreferrer" onClick={() => trackPortalEvent("resource_share", { method: "whatsapp", ...category }, note.id)}>
                <MessageCircle size={16} className="mr-2" aria-hidden="true" /> WhatsApp
              </a>
            </Button>
          </section>
          {richText.html && (
            <div
              className="prose prose-slate dark:prose-invert max-w-none"
              dangerouslySetInnerHTML={{
                __html: richText.html,
              }}
            />
          )}
          {note.tags.length > 0 && <ul aria-label="Topics" className="flex flex-wrap gap-2">
            {note.tags.map((tag) => <li key={tag}><Link to={`/notes/?search=${encodeURIComponent(tag)}`} className="rounded-full border px-3 py-1 text-sm hover:text-accent">{tag}</Link></li>)}
          </ul>}
        </article>
        {note.subject_id && (related.isPending || related.data?.length > 0) && (
          <section className="space-y-4">
            <h2 className="font-display text-2xl font-bold">Related study materials</h2>
            {related.isPending ? <StudySkeletons />
              : <StudyCardGrid>{related.data.map((item) => <StudyResourceCard key={item.id} note={item} />)}</StudyCardGrid>}
          </section>
        )}
      </div>
    </Layout>
  );
}

export default function NoteResource() {
  const { slug } = useParams();
  const valid = Boolean(slug && studySlug.test(slug));
  const note = useQuery({
    queryKey: ["public-note", slug], queryFn: ({ signal }) => getStudyResource(slug, signal), enabled: valid,
    retry: false, staleTime: 10_000, refetchOnWindowFocus: true,
  });
  if (!valid || (note.isSuccess && !note.data)) return <NotFound />;
  if (note.data) {
    return (
      <NoteContent
        key={slug}
        note={note.data}
        retry={() => {
          void note.refetch();
        }}
      />
    );
  }
  return (
    <Layout>
      {note.isError && (
        <Seo
          title="Study resource temporarily unavailable | Uyarcha"
          noIndex={true}
        />
      )}
      <div className="container max-w-5xl space-y-4 py-10">
        {note.isError ? <><p role="alert">The study resource is temporarily unavailable.</p><Button variant="outline" onClick={() => note.refetch()}>Try again</Button></>
          : <><Skeleton className="h-12 w-3/4" /><Skeleton className="h-32 w-full" /></>}
      </div>
    </Layout>
  );
}
