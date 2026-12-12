import { lazy, Suspense, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, Save, Send } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import "react-quill/dist/quill.snow.css";
import CurriculumFields from "@/components/cms/CurriculumFields";
import { CmsError, CmsField, CmsHeading, CmsLoading, cmsInput, cmsPanel } from "@/components/cms/CmsControls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useCmsAccess } from "@/lib/cmsAccess";
import { DRIVE_LINK_ERROR, DRIVE_LINK_MAX_LENGTH, normalizeDriveLink } from "@/lib/driveLink";
import {
  changeNoteStatus, cmsCategoryKey, cmsSlug, getCmsNote, getCurriculum, getSubjectCurricula,
  listNoteCategories, saveCmsNote, type CmsNote, type NoteStatus,
} from "@/lib/cmsApi";
import { refreshNoteLists } from "@/lib/cmsQueryKeys";
import { sanitizeArticleContent } from "@/lib/sanitize";
import { resourcePath, trackFilters, type StudyFilter, type StudyTrack } from "@/lib/study";
import { useCurriculumScope, useStudyModules } from "@/lib/studyApi";

const RichText = lazy(() => import("react-quill"));
const toolbar = { toolbar: [[{ header: [2, 3, false] }], ["bold", "italic", "underline"], [{ list: "ordered" }, { list: "bullet" }], ["blockquote", "code-block", "link", "clean"]] };
const emptyNote: Partial<CmsNote> = {
  title: "", slug: "", description: "", content: "", tags: [], module_id: null,
  external_url: null, allow_index: true, is_featured: false, status: "draft",
};

function FieldText({ label, value, onChange, maxLength, required, type = "text" }: {
  label: string; value?: string; onChange: (value: string) => void; maxLength: number; required?: boolean; type?: string;
}) {
  return <CmsField label={label}><Input type={type} value={value || ""} onChange={(event) => onChange(event.target.value)}
    maxLength={maxLength} required={required} /></CmsField>;
}

function localDate(date: string | null) {
  if (!date) return "";
  const value = new Date(date);
  return new Date(value.valueOf() - value.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
}

function Preview({ note, open, close }: { note: Partial<CmsNote>; open: boolean; close: () => void }) {
  const link = normalizeDriveLink(note.external_url);
  return <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
    <DialogContent className="max-h-[88dvh] overflow-y-auto sm:max-w-3xl">
      <DialogHeader><DialogTitle>{note.title || "Untitled study resource"}</DialogTitle><DialogDescription>Editorial preview</DialogDescription></DialogHeader>
      {note.description && <p className="text-sm text-muted-foreground">{note.description}</p>}
      {note.content && <div className="prose prose-sm dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: sanitizeArticleContent(note.content) }} />}
      {link ? <Button asChild variant="outline"><a href={link} target="_blank" rel="noopener noreferrer">Open Google Drive link</a></Button>
        : <p className="text-sm text-muted-foreground">Add a valid Google Drive link to preview the resource.</p>}
    </DialogContent>
  </Dialog>;
}

function EditorForm({ source, track, originalPlacements, duplicate, startPreview }: {
  source?: CmsNote; track?: StudyTrack; originalPlacements: string[]; duplicate: boolean; startPreview: boolean;
}) {
  const { role } = useCmsAccess();
  const navigate = useNavigate();
  const client = useQueryClient();
  const [note, setNote] = useState<Partial<CmsNote>>(() => {
    if (!source) return emptyNote;
    if (!duplicate) return source;
    return { ...source, id: undefined, title: `${source.title.slice(0, 190)} (copy)`, slug: `${source.slug.slice(0, 105).replace(/-$/, "")}-copy`,
      status: "draft", published_at: null, external_url: null, canonical_url: "", is_featured: false };
  });
  const [filters, setFilters] = useState<StudyFilter>(() => track ? trackFilters(track) : {});
  const [manualSlug, setManualSlug] = useState(Boolean(source));
  const [tags, setTags] = useState(source?.tags.join(", ") || "");
  const [publishDate, setPublishDate] = useState(duplicate ? "" : localDate(source?.published_at));
  const [placements, setPlacements] = useState(originalPlacements.filter((id) => id !== track?.curriculum_id));
  const [preview, setPreview] = useState(startPreview);
  const [validation, setValidation] = useState<Error | null>(null);
  const readonly = role === "contributor" && !duplicate && source && source.status !== "draft";
  const scope = useCurriculumScope(filters);
  const subject = scope.data?.subject_id;
  const primary = scope.data?.curriculum_id;
  const categories = useQuery({ queryKey: cmsCategoryKey, queryFn: listNoteCategories });
  const modules = useStudyModules(subject);
  const alternatives = useQuery({ queryKey: ["cms-subject-curricula", subject], queryFn: () => getSubjectCurricula(subject), enabled: Boolean(subject) });
  const save = useMutation({
    mutationFn: async ({ review, link }: { review: boolean; link: string }) => {
      const unchangedDate = !duplicate && publishDate === localDate(source?.published_at);
      const payload = {
        ...note, slug: note.slug?.trim(), subject_id: subject, primary_curriculum_id: primary,
        external_url: link,
        tags: [...new Set(tags.split(",").map((tag) => tag.trim()).filter(Boolean))],
        published_at: unchangedDate ? source?.published_at ?? null : publishDate ? new Date(publishDate).toISOString() : null,
      };
      const id = await saveCmsNote(payload, placements, duplicate ? undefined : source?.updated_at);
      let reviewFailed = false;
      if (review) {
        try { await changeNoteStatus([id], "review"); } catch { reviewFailed = true; }
      }
      return { review, reviewFailed };
    },
    onSuccess: ({ review, reviewFailed }) => {
      refreshNoteLists(client);
      if (reviewFailed) toast.warning("Draft saved. Submit for review again from the Notes table.");
      else toast.success(review ? "Draft submitted for review" : "Note saved");
      navigate("/admin/notes");
    },
  });

  function update<K extends keyof CmsNote>(field: K, value: CmsNote[K]) {
    setNote((current) => ({ ...current, [field]: value }));
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const review = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value") === "review";
    if (!primary || !subject || !note.category_id) {
      setValidation(new Error("Choose a curriculum subject and a resource category."));
      return;
    }
    if (!note.slug || !note.title?.trim() || note.title.trim().length < 3) {
      setValidation(new Error("Enter a title with at least three characters and a URL slug."));
      return;
    }
    const link = normalizeDriveLink(note.external_url);
    if (!link) {
      setValidation(new Error(DRIVE_LINK_ERROR));
      return;
    }
    if (note.status === "published" && !note.distribution_rights?.trim()) {
      setValidation(new Error("Publishing requires distribution rights."));
      return;
    }
    setValidation(null);
    save.mutate({ review, link });
  }

  const label = duplicate ? "Duplicate note metadata" : source ? "Edit note" : "Add note";
  return (
    <div className="space-y-5">
      <Link to="/admin/notes" className="inline-flex items-center gap-2 text-sm font-semibold text-muted-foreground hover:text-foreground"><ArrowLeft size={15} aria-hidden="true" /> Notes</Link>
      <CmsHeading title={readonly ? "Note details" : label} action={<Button variant="outline" onClick={() => setPreview(true)}><Eye size={16} className="mr-2" /> Preview</Button>} />
      {source?.review_requested_at && !duplicate && source.status === "draft" && <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">Submitted for editorial review.</p>}
      {validation && <CmsError error={validation} />}
      {save.error && <CmsError error={save.error} />}
      <form className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_320px]" onSubmit={submit}>
        <fieldset disabled={Boolean(readonly) || save.isPending} className="min-w-0 space-y-5">
          <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`}>
            <h2 className="font-semibold">Content</h2>
            <FieldText label="Note title" value={note.title} onChange={(title) => setNote({ ...note, title, slug: manualSlug ? note.slug : cmsSlug(title) })} maxLength={200} required />
            <CmsField label="Short description"><Textarea rows={3} value={note.description || ""} maxLength={600} onChange={(event) => update("description", event.target.value)} /></CmsField>
            <div className="space-y-1.5">
              <p id="note-content-label" className="text-sm font-medium">Rich text content</p>
              <div aria-labelledby="note-content-label" role="group">
                <Suspense fallback={<CmsLoading />}><RichText theme="snow" modules={toolbar} readOnly={Boolean(readonly) || save.isPending} value={note.content || ""} onChange={(html) => update("content", html)} /></Suspense>
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <FieldText label="Author or contributor" value={note.author} onChange={(value) => update("author", value)} maxLength={150} />
              <FieldText label="Source" value={note.source} onChange={(value) => update("source", value)} maxLength={500} />
            </div>
            <CmsField label="Distribution rights"><Textarea value={note.distribution_rights || ""} maxLength={500} rows={2}
              onChange={(event) => update("distribution_rights", event.target.value)} placeholder="Record the license or permission to publish this material." /></CmsField>
            <FieldText label="Tags (comma-separated)" value={tags} onChange={setTags} maxLength={1100} />
          </section>
          <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`}>
            <h2 className="font-semibold">Academic information</h2>
            <CurriculumFields value={filters} onChange={(next) => {
              if (next.subject !== filters.subject || next.university !== filters.university) {
                update("module_id", null);
                setPlacements([]);
              }
              setFilters(next);
            }} />
            {scope.error && <CmsError error={scope.error} retry={() => scope.refetch()} />}
            <div className="grid gap-3 sm:grid-cols-2">
              <CmsField label="Subject code"><Input readOnly value={scope.data?.subject_code || ""} /></CmsField>
              <CmsField label="Module"><select className={cmsInput} value={note.module_id || ""} disabled={!subject || modules.isPending}
                onChange={(event) => update("module_id", event.target.value || null)}>
                <option value="">No module</option>{modules.data?.map((item) => <option value={item.id} key={item.id}>Module {item.number} · {item.name}</option>)}
              </select></CmsField>
              <CmsField label="Resource type"><select required className={cmsInput} value={note.category_id || ""} onChange={(event) => update("category_id", event.target.value)}>
                <option value="">Select resource type</option>{categories.data?.map((item) => <option value={item.id} key={item.id}>{item.name}</option>)}
              </select></CmsField>
              <FieldText label="Academic year" value={note.academic_year} onChange={(value) => update("academic_year", value)} maxLength={40} />
              <FieldText label="Examination session" value={note.exam_session} onChange={(value) => update("exam_session", value)} maxLength={100} />
            </div>
            {[categories.error, modules.error, alternatives.error].filter(Boolean).map((error, index) => <CmsError key={index} error={error} />)}
            {(alternatives.data?.length ?? 0) > 1 && <fieldset className="space-y-2 rounded-lg border border-border p-3">
              <legend className="px-1 text-sm font-medium">Other curricula for this subject</legend>
              {alternatives.data.filter((item) => item.curriculum_id !== primary).map((item) => (
                <label key={item.curriculum_id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={placements.includes(item.curriculum_id)} onChange={(event) => setPlacements(event.target.checked
                    ? [...placements, item.curriculum_id] : placements.filter((id) => id !== item.curriculum_id))} />
                  {item.scheme_name} · {item.course_name} · {item.branch_name} · S{item.semester_number}
                </label>
              ))}
            </fieldset>}
          </section>
          <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`}>
            <h2 className="font-semibold">Resource link</h2>
            <FieldText label="Google Drive URL" type="url" value={note.external_url} onChange={(value) => update("external_url", value)}
              maxLength={DRIVE_LINK_MAX_LENGTH} required />
            <p className="text-sm text-muted-foreground">Set general access to Anyone with the link and select Viewer before publishing.</p>
          </section>
        </fieldset>
        <fieldset disabled={Boolean(readonly) || save.isPending} className="min-w-0 space-y-5">
          <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`}>
            <h2 className="font-semibold">Publication</h2>
            <CmsField label="Status"><select className={cmsInput} value={note.status} disabled={role === "contributor"}
              onChange={(event) => update("status", event.target.value as NoteStatus)}>
              <option value="draft">Draft</option><option value="published">Published</option><option value="archived">Archived</option>
            </select></CmsField>
            <CmsField label="Publication date and time"><Input type="datetime-local" value={publishDate} disabled={role === "contributor"} onChange={(event) => setPublishDate(event.target.value)} /></CmsField>
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={note.is_featured} disabled={role === "contributor"}
              onChange={(event) => update("is_featured", event.target.checked)} /> Feature on Notes</label>
            {!readonly && <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={save.isPending}><Save size={15} className="mr-2" />{save.isPending ? "Saving…" : "Save note"}</Button>
              {role === "contributor" && <Button type="submit" value="review" variant="outline" disabled={save.isPending}><Send size={15} className="mr-2" /> Submit for review</Button>}
            </div>}
          </section>
          <section className={`${cmsPanel} space-y-4 p-4 sm:p-5`}>
            <h2 className="font-semibold">Search and sharing</h2>
            <FieldText label="URL slug" value={note.slug} onChange={(value) => { setManualSlug(true); update("slug", value); }} maxLength={120} required />
            {note.slug && <p className="break-all text-xs text-muted-foreground">{resourcePath(note.slug)}</p>}
            <FieldText label="SEO title" value={note.seo_title} onChange={(value) => update("seo_title", value)} maxLength={100} />
            <CmsField label="Meta description"><Textarea rows={3} maxLength={320} value={note.seo_description || ""} onChange={(event) => update("seo_description", event.target.value)} /></CmsField>
            <FieldText label="Open Graph image URL" type="url" value={note.og_image} onChange={(value) => update("og_image", value)} maxLength={1024} />
            <FieldText label="Canonical URL" type="url" value={note.canonical_url} onChange={(value) => update("canonical_url", value)} maxLength={1024} />
            <label className="flex gap-2 text-sm"><input type="checkbox" checked={note.allow_index}
              onChange={(event) => update("allow_index", event.target.checked)} /> Allow search engine indexing</label>
          </section>
        </fieldset>
      </form>
      <Preview note={note} open={preview} close={() => setPreview(false)} />
    </div>
  );
}

export default function NoteEditor() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const clone = params.get("duplicate");
  const sourceId = id || clone;
  const source = useQuery({ queryKey: ["cms-note", sourceId], queryFn: ({ signal }) => getCmsNote(sourceId, signal), enabled: Boolean(sourceId), retry: false, staleTime: 0, gcTime: 0 });
  const placement = source.data?.note.primary_curriculum_id;
  const track = useQuery({ queryKey: ["cms-curriculum", placement], queryFn: () => getCurriculum(placement), enabled: Boolean(placement), retry: false });
  if (source.error || track.error) return <><CmsHeading title="Note unavailable" /><CmsError error={source.error || track.error} /></>;
  if (sourceId && (source.isPending || track.isPending)) return <CmsLoading />;
  return <EditorForm key={`${sourceId ?? "new"}:${params.get("preview") ?? ""}`} source={source.data?.note} track={track.data}
    originalPlacements={source.data?.placements ?? []} duplicate={!id && Boolean(clone)} startPreview={params.has("preview")} />;
}
