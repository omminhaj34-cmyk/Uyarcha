import { ChevronRight, ExternalLink, Eye, FileText } from "lucide-react";
import { Link } from "react-router-dom";
import { trackAnalyticsEvent } from "@/lib/analytics";
import { normalizeDriveLink } from "@/lib/driveLink";
import { resourcePath, type ResourceCardData } from "@/lib/study";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function StudyBreadcrumbs({ items }: { items: Array<{ label: string; path: string }> }) {
  return (
    <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
      <ol className="flex flex-wrap items-center gap-2">
        {items.map(({ label, path }, index) => (
          <li key={path} className="flex items-center gap-2">
            {index > 0 && <ChevronRight size={13} aria-hidden="true" />}
            {index === items.length - 1
              ? <span aria-current="page" className="font-semibold text-foreground">{label}</span>
              : <Link to={path} className="hover:text-accent">{label}</Link>}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function StudyCardGrid({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">{children}</div>;
}

export function StudySkeletons() {
  return <StudyCardGrid>{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-44 rounded-xl" />)}</StudyCardGrid>;
}

export function DriveResourceLink({ note, source }: { note: Pick<ResourceCardData, "external_url" | "category_kind">; source: "catalog" | "resource" }) {
  const href = normalizeDriveLink(note.external_url);
  if (!href) return <span className="text-sm text-muted-foreground">Google Drive link unavailable</span>;
  const track = () => trackAnalyticsEvent("note_drive_click", note.category_kind ? { source, resource_type: note.category_kind } : { source });
  return <Button asChild size={source === "catalog" ? "sm" : "default"}>
    <a href={href} target="_blank" rel="nofollow noopener noreferrer" onClick={track}
      onAuxClick={(event) => { if (event.button === 1) track(); }}>
      External download <ExternalLink size={14} className="ml-2" aria-hidden="true" />
    </a>
  </Button>;
}

export function StudyResourceCard({ note }: { note: ResourceCardData }) {
  const placement = [note.university_name, note.branch_name, note.semester_number ? `S${note.semester_number}` : ""].filter(Boolean).join(" · ");
  const resourceType = [note.category_name, note.module_number && `Module ${note.module_number}`].filter(Boolean).join(" · ");
  const subject = [note.subject_name, note.subject_code, note.exam_session].filter(Boolean).join(" · ");
  return (
    <article className="flex h-full flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm">
      <div className="flex flex-1 flex-col p-5">
        {resourceType && <p className="mb-2 flex items-center gap-2 text-xs font-semibold text-muted-foreground">
          <FileText size={15} className="text-accent" aria-hidden="true" />
          {resourceType}
        </p>}
        <h3 className="font-display text-lg font-bold leading-snug">
          <Link reloadDocument to={resourcePath(note.slug)} className="hover:text-accent">{note.title}</Link>
        </h3>
        {subject && <p className="mt-1 text-sm text-muted-foreground">{subject}</p>}
        {placement && <p className="mt-1 text-xs text-muted-foreground">{placement}</p>}
        {note.description && <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{note.description}</p>}
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
          <DriveResourceLink note={note} source="catalog" />
          <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Eye size={13} aria-hidden="true" /> {note.view_count} views</span>
        </div>
      </div>
    </article>
  );
}
