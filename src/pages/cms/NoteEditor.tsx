import { lazy, Suspense, useState, type FormEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronDown, Eye, Plus, Save, Send } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import "react-quill-new/dist/quill.snow.css";
import AddNoteSubject from "@/components/cms/AddNoteSubject";
import CurriculumFields from "@/components/cms/CurriculumFields";
import { CmsError, CmsField, CmsHeading, CmsLoading, cmsInput, cmsPanel } from "@/components/cms/CmsControls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCmsAccess } from "@/lib/cmsAccess";
import { DRIVE_LINK_MAX_LENGTH, normalizeDriveLink } from "@/lib/driveLink";
import {
  changeNoteStatus, cmsCategoryKey, cmsCurriculumOptionsKey, getCmsNote, getSubjectCurricula,
  listNoteCategories, saveCmsNote, type CmsCurriculum, type CmsCurriculumOption, type CmsNote,
} from "@/lib/cmsApi";
import { refreshCurriculum, refreshNoteLists } from "@/lib/cmsQueryKeys";
import { CMS_SLUG_ERROR, CMS_SLUG_MAX_LENGTH, isCmsSlug, suggestNoteSlug } from "@/lib/cmsSlug";
import { safeRichText } from "@/lib/safeRichText";
import { SITE_URL } from "@/lib/seo";
import { resourcePath, studyLevels } from "@/lib/study";
import { useStudyModules } from "@/lib/studyApi";

const RichText = lazy(() => import("react-quill-new"));
const toolbar = { toolbar: [[{ header: [2, 3, false] }], ["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["blockquote", "code-block", "link", "clean"]] };
const emptyNote: Partial<CmsNote> = { allow_index: true, is_featured: false, status: "draft" };
type SaveAction = "save" | "publish" | "review";
type LoadedNote = Awaited<ReturnType<typeof getCmsNote>>;

function FieldText({ label, value, onChange, maxLength, required, type = "text", placeholder, readOnly }: {
  label: string; value?: string | null; onChange: (value: string) => void; maxLength: number;
  required?: boolean; type?: string; placeholder?: string; readOnly?: boolean;
}) {
  return <CmsField label={required ? `${label} *` : label}><Input type={type} value={value ?? ""} placeholder={placeholder}
    onChange={(event) => onChange(event.target.value)} maxLength={maxLength} required={required} readOnly={readOnly} /></CmsField>;
}

function OptionalSection({ title, children }: { title: string; children: ReactNode }) {
  return <details className={`${cmsPanel} group`}>
    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-xl p-4 font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:px-5">
      {title}<ChevronDown size={17} className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden="true" />
    </summary>
    <div className="space-y-4 border-t border-border p-4 sm:p-5">{children}</div>
  </details>;
}

function localSchedule(date?: string | null) {
  if (!date || Date.parse(date) <= Date.now()) return "";
  const value = new Date(date);
  return new Date(value.valueOf() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function Preview({
  note,
  slug,
  storedSlug,
  open,
  close,
}: {
  note: Partial<CmsNote>;
  slug: string;
  storedSlug?: string;
  open: boolean;
  close: () => void;
}) {
  if (!open) return null;

  const link = normalizeDriveLink(note.external_url);
  const result = safeRichText(note.content);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close();
      }}
    >
      <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {note.title || "Untitled study resource"}
          </DialogTitle>

          <DialogDescription>
            Editorial preview
          </DialogDescription>
        </DialogHeader>

        {isCmsSlug(slug) ? (
          <p className="break-all text-sm text-muted-foreground">
            {slug === storedSlug
              ? "URL path"
              : "Proposed URL path"}{" "}
            <code>{resourcePath(slug)}</code>
          </p>
        ) : (
          <p className="text-sm text-destructive">
            {CMS_SLUG_ERROR}
          </p>
        )}

        {note.description && (
          <p className="text-sm text-muted-foreground">
            {note.description}
          </p>
        )}

        {result.success === false ? (
          <div
            role="alert"
            className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
          >
            <p className="font-semibold">
              Unable to preview rich text content.
            </p>

            <p className="mt-1">
              {result.error}
            </p>

            <p className="mt-2">
              Close the preview and correct the content
              before saving or publishing.
              Your unsaved content has been preserved.
            </p>
          </div>
        ) : (
          result.html && (
            <div
              className="prose prose-sm max-w-none dark:prose-invert"
              dangerouslySetInnerHTML={{
                __html: result.html,
              }}
            />
          )
        )}

        {link ? (
          <Button asChild variant="outline">
            <a
              href={link}
              target="_blank"
              rel="nofollow noopener noreferrer"
            >
              External download
            </a>
          </Button>
        ) : (
          <p className="text-sm text-muted-foreground">
            Add a valid Google Drive link to preview
            the resource.
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}

function EditorForm({ loaded, duplicate, startPreview }: { loaded?: LoadedNote; duplicate: boolean; startPreview: boolean }) {
  const source = loaded?.note;

const [loadedContent] = useState(() =>
  safeRichText(source?.content)
);

const contentLoadError =
  loadedContent.success === false
    ? loadedContent.error
    : null;
  const { role } = useCmsAccess();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [note, setNote] = useState<Partial<CmsNote>>(() => {
    if (!source) return emptyNote;
    const safeSource = {
  ...source,
  content:
    loadedContent.success === true
      ? loadedContent.html
      : "",
};
    if (!duplicate) return safeSource;
    return { ...safeSource, id: undefined, title: `${source.title.slice(0, 190)} (copy)`, slug: undefined,
      status: "draft", published_at: null, external_url: null, canonical_url: null, is_featured: false };
  });
  const [scope, setScope] = useState<CmsCurriculum>(loaded?.curriculum ?? {});
  const [primary, setPrimary] = useState(source?.primary_curriculum_id ?? null);
  const [subjectCode, setSubjectCode] = useState(loaded?.subjectCode ?? "");
  const [placements, setPlacements] = useState((loaded?.placements ?? []).filter((id) => id !== primary));
  const [tags, setTags] = useState(source?.tags.join(", ") ?? "");
  const [initialSchedule] = useState(() => duplicate ? "" : localSchedule(source?.published_at));
  const [publishDate, setPublishDate] = useState(initialSchedule);
  const [preview, setPreview] = useState(startPreview);
  const [addingSubject, setAddingSubject] = useState(false);
  const readonly = role === "contributor" && !duplicate && source && source.status !== "draft";
  const canPublish = role === "editor" || role === "super_admin";
  const categories = useQuery({ queryKey: cmsCategoryKey, queryFn: listNoteCategories });
  const modules = useStudyModules(scope.subject);
  const alternatives = useQuery({
    queryKey: ["cms-subject-curricula", scope.subject], queryFn: () => getSubjectCurricula(scope.subject), enabled: Boolean(scope.subject),
  });
  const otherCurricula = alternatives.data?.filter((item) => item.curriculum_id !== primary) ?? [];
  const save = useMutation({
    mutationFn: async (action: SaveAction) => {
  if (contentLoadError) {
    throw new Error(
      "The stored note content could not be loaded safely. Saving is disabled to prevent data loss."
    );
  }
      const status = action === "publish" ? "published" : note.status;
      const scheduled = publishDate ? new Date(publishDate) : null;
      if (scheduled && !Number.isFinite(scheduled.valueOf())) throw new Error("Enter a valid publication date and time.");
      const publishedAt = scheduled && publishDate === initialSchedule ? source?.published_at : scheduled?.toISOString() ?? null;
      const anchor = studyLevels.slice(0, -1).filter((level) => scope[level]).pop();
      const location = !primary && anchor ? { [`${anchor}_id`]: scope[anchor] } : {};
      const id = await saveCmsNote({
        ...note, ...location, subject_id: scope.subject ?? null, primary_curriculum_id: primary, status,
        tags: [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))],
        published_at: publishedAt,
      }, placements, duplicate ? undefined : source?.updated_at);
      if (action === "review") {
        try { await changeNoteStatus([id], "review"); }
        catch {
          toast.warning("Draft saved. Submit it for review from the Notes table.");
          return;
        }
        return "Draft submitted for review";
      }
      if (status === "published") return scheduled && scheduled.valueOf() > Date.now() ? "Publication scheduled" : action === "publish" ? "Note published" : "Changes saved";
      return status === "draft" ? "Draft saved" : "Changes saved";
    },
    onSuccess: (message) => {
      refreshNoteLists(client);
      if (message) toast.success(message);
      navigate("/admin/notes");
    },
  });

  function update<K extends keyof CmsNote>(field: K, value: CmsNote[K]) {
    setNote((current) => ({ ...current, [field]: value }));
  }

  function changeScope(next: CmsCurriculum, option?: CmsCurriculumOption) {
    if (next.subject !== scope.subject) {
      update("module_id", null);
      setPlacements([]);
    }
    setScope(next);
    setPrimary(option?.curriculum_id ?? null);
    setSubjectCode(option?.code ?? "");
  }

  function selectAddedSubject(university: string, subject: CmsCurriculumOption) {
    const key = scope.semester ? cmsCurriculumOptionsKey("subject", scope.semester) : cmsCurriculumOptionsKey("university_subject", university);
    client.setQueryData<CmsCurriculumOption[]>(key, (options = []) =>
      options.some((item) => item.id === subject.id) ? options : [...options, subject]);
    changeScope({ ...scope, university, subject: subject.id }, subject);
    refreshCurriculum(client);
    setAddingSubject(false);
    toast.success("Subject selected");
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readonly || save.isPending || contentLoadError) return;
    save.mutate("save");
  }

  const label = duplicate ? "Duplicate note metadata" : source ? "Edit note" : "Add note";
  const storedSlug = duplicate ? undefined : source?.slug;
  const defaultSlug = storedSlug ?? suggestNoteSlug(note.title ?? "");
  const proposedSlug = note.slug?.trim() || defaultSlug;
  const slugLocked = Boolean(storedSlug && source?.status === "published");
  const canonicalPreview = isCmsSlug(proposedSlug) ? `${SITE_URL}${resourcePath(proposedSlug)}` : "Generated from the URL slug";
  return (
    <div className="space-y-5">
      <Link to="/admin/notes" className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={15} aria-hidden="true" /> Notes</Link>
      <CmsHeading title={readonly ? "Note details" : label} />
      {source?.review_requested_at && !duplicate && source.status === "draft" && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Submitted for editorial review.</p>}
      {contentLoadError && (
  <div
    role="alert"
    className="rounded-lg border border-destructive/30 bg-destructive/10 p-4 text-sm text-destructive"
  >
    <p className="font-semibold">
      Stored note content could not be loaded safely.
    </p>

    <p className="mt-1">
      {contentLoadError}
    </p>

    <p className="mt-2">
      Editing and publication are disabled to protect
      the original stored content.
    </p>
  </div>
)}

{save.error && <CmsError error={save.error} />}
      <form className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]" onSubmit={submit} noValidate>
        <fieldset disabled={Boolean(readonly) || save.isPending || Boolean(contentLoadError)} className="min-w-0 space-y-5">
          <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`} aria-labelledby="note-essentials">
            <h2 id="note-essentials" className="font-semibold">Essential Content</h2>
            <FieldText label="Note title" value={note.title} onChange={(value) => update("title", value)} maxLength={200} required />
            <CmsField label="Short description *"><Textarea required rows={3} value={note.description ?? ""} maxLength={600}
              onChange={(event) => update("description", event.target.value)} /></CmsField>
            <div className="space-y-1.5">
              <p id="note-content-label" className="text-sm font-medium">Rich text content *</p>
              <div aria-labelledby="note-content-label" role="group">
                <Suspense fallback={<CmsLoading />}><RichText className="cms-rich-text" useSemanticHTML={false} theme="snow" modules={toolbar} readOnly={Boolean(readonly) || save.isPending || Boolean(contentLoadError)}
                  value={note.content ?? ""} onChange={(html) => update("content", html)} /></Suspense>
              </div>
            </div>
            <FieldText label="Google Drive resource link" type="url" value={note.external_url} onChange={(value) => update("external_url", value)}
              maxLength={DRIVE_LINK_MAX_LENGTH} required />
            <p className="text-sm text-muted-foreground">For a public resource, set Google Drive access to Anyone with the link and select Viewer.</p>
          </section>
          <OptionalSection title="Additional Information">
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldText label="Author or contributor" value={note.author} onChange={(value) => update("author", value)} maxLength={150} />
              <FieldText label="Source" value={note.source} onChange={(value) => update("source", value)} maxLength={500} />
            </div>
            <CmsField label="Distribution rights"><Textarea value={note.distribution_rights ?? ""} maxLength={500} rows={2}
              onChange={(event) => update("distribution_rights", event.target.value)} /></CmsField>
            <FieldText label="Tags (comma-separated)" value={tags} onChange={setTags} maxLength={1100} />
          </OptionalSection>
          <OptionalSection title="Academic Information">
            <CurriculumFields value={scope} onChange={changeScope} />
            {canPublish && <Button type="button" size="sm" variant="outline" onClick={() => setAddingSubject(true)}>
              <Plus size={15} className="mr-1.5" aria-hidden="true" /> Add Subject
            </Button>}
            <div className="grid gap-3 sm:grid-cols-2">
              <CmsField label="Subject code"><Input readOnly value={subjectCode} /></CmsField>
              <CmsField label="Module"><select className={cmsInput} value={note.module_id ?? ""} disabled={!scope.subject || modules.isPending}
                onChange={(event) => update("module_id", event.target.value || null)}>
                <option value="">No module</option>{modules.data?.map((item) => <option value={item.id} key={item.id}>Module {item.number} · {item.name}</option>)}
              </select></CmsField>
              <CmsField label="Resource type"><select className={cmsInput} value={note.category_id ?? ""} onChange={(event) => update("category_id", event.target.value || null)}>
                <option value="">No resource type</option>{categories.data?.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select></CmsField>
              <FieldText label="Academic year" value={note.academic_year} onChange={(value) => update("academic_year", value)} maxLength={40} />
              <FieldText label="Examination session" value={note.exam_session} onChange={(value) => update("exam_session", value)} maxLength={100} />
            </div>
            {categories.error && <CmsError error={categories.error} retry={() => categories.refetch()} />}
            {modules.error && <CmsError error={modules.error} retry={() => modules.refetch()} />}
            {alternatives.error && <CmsError error={alternatives.error} retry={() => alternatives.refetch()} />}
            {otherCurricula.length > 0 && <fieldset className="space-y-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-medium">Other curricula for this subject</legend>
              {otherCurricula.map((item) => <label key={item.curriculum_id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={placements.includes(item.curriculum_id)} onChange={(event) => setPlacements(event.target.checked
                  ? [...placements, item.curriculum_id] : placements.filter((id) => id !== item.curriculum_id))} />
                {item.scheme_name} · {item.course_name} · {item.branch_name} · S{item.semester_number}
              </label>)}
            </fieldset>}
          </OptionalSection>
          <OptionalSection title="Advanced SEO Settings">
            <FieldText label="URL slug" value={note.slug} onChange={(value) => update("slug", value)} maxLength={CMS_SLUG_MAX_LENGTH}
              placeholder={defaultSlug} readOnly={slugLocked} />
            <p className="text-xs text-muted-foreground">{slugLocked ? "The published URL is fixed." : storedSlug
              ? "Leave blank to keep the current URL." : "Leave blank to generate a unique URL from the title."}</p>
            <FieldText label="SEO title" value={note.seo_title} onChange={(value) => update("seo_title", value)} maxLength={100}
              placeholder={note.title?.trim().slice(0, 100)} />
            <CmsField label="Meta description"><Textarea rows={3} maxLength={320} value={note.seo_description ?? ""}
              placeholder={note.description?.trim().slice(0, 320)} onChange={(event) => update("seo_description", event.target.value)} /></CmsField>
            <FieldText label="Open Graph image URL" type="url" value={note.og_image} onChange={(value) => update("og_image", value)} maxLength={1024} />
            <FieldText label="Canonical URL" type="url" value={note.canonical_url} onChange={(value) => update("canonical_url", value)} maxLength={1024}
              placeholder={canonicalPreview} />
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={note.allow_index ?? true}
              onChange={(event) => update("allow_index", event.target.checked)} /> Allow search engine indexing</label>
          </OptionalSection>
        </fieldset>
        <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`} aria-labelledby="note-publication">
          <h2 id="note-publication" className="font-semibold">Publication Controls</h2>
          <label className="flex gap-2 text-sm">
            <input
              type="checkbox"
              checked={note.allow_index === false}
              onChange={(event) => update("allow_index", !event.target.checked)}
            />
            <span>Noindex (keep thin resource out of search engine index)</span>
          </label>
          {canPublish && <fieldset disabled={save.isPending || Boolean(contentLoadError)} className="space-y-3">
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={note.is_featured ?? false}
              onChange={(event) => update("is_featured", event.target.checked)} /> Featured note</label>
            <CmsField label="Schedule publication"><Input type="datetime-local" value={publishDate}
              onChange={(event) => setPublishDate(event.target.value)} /></CmsField>
            <p className="text-xs text-muted-foreground">Times use your device’s time zone. Leave blank to publish immediately.</p>
          </fieldset>}
          <div className="flex flex-wrap gap-2">
            {!readonly && <Button type="submit" variant={canPublish && note.status !== "published" ? "outline" : "default"} disabled={save.isPending || Boolean(contentLoadError)}>
              <Save size={15} className="mr-1.5" aria-hidden="true" />{save.isPending ? "Saving…" : note.status === "draft" ? "Save Draft" : "Save changes"}
            </Button>}
            <Button
  type="button"
  variant="outline"
  disabled={Boolean(contentLoadError)}
  onClick={() => setPreview(true)}
><Eye size={16} className="mr-1.5" aria-hidden="true" /> Preview</Button>
            {canPublish && note.status !== "published" && <Button type="button" disabled={save.isPending || Boolean(contentLoadError)} onClick={() => save.mutate("publish")}>
              <Send size={15} className="mr-1.5" aria-hidden="true" /> Publish
            </Button>}
            {!readonly && role === "contributor" && <Button type="button" variant="outline" disabled={save.isPending || Boolean(contentLoadError)} onClick={() => save.mutate("review")}>Submit for review</Button>}
          </div>
        </section>
      </form>
      {!contentLoadError && (
  <Preview
    note={note}
    slug={proposedSlug}
    storedSlug={storedSlug}
    open={preview}
    close={() => setPreview(false)}
  />
)}
      {addingSubject && <AddNoteSubject scope={scope} onSave={selectAddedSubject} close={() => setAddingSubject(false)} />}
    </div>
  );
}

export default function NoteEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const clone = params.get("duplicate");
  const sourceId = id || clone;
  const source = useQuery({
    queryKey: ["cms-note", sourceId], queryFn: ({ signal }) => getCmsNote(sourceId, signal),
    enabled: Boolean(sourceId), retry: false, staleTime: 0, gcTime: 0,
  });
  if (source.error) return <><CmsHeading title="Note unavailable" /><CmsError error={source.error} retry={() => source.refetch()} /></>;
  if (sourceId && source.isPending) return <CmsLoading />;
  return <EditorForm key={`${id ?? "new"}:${clone ?? ""}:${params.get("preview") ?? ""}`} loaded={source.data}
    duplicate={!id && Boolean(clone)} startPreview={params.has("preview")} />;
}
