import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus, Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { CmsConfirm, CmsEmpty, CmsError, CmsField, CmsHeading, CmsLoading, CmsPager, cmsInput, cmsPanel, type ConfirmDetails } from "@/components/cms/CmsControls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { changeNoteStatus, cmsCategoryKey, cmsDate, cmsPageSize, listCmsNotes, listNoteCategories, type NoteAction, type NoteRow, type NoteSort } from "@/lib/cmsApi";
import { useCmsAccess } from "@/lib/cmsAccess";
import { refreshNoteLists } from "@/lib/cmsQueryKeys";
import { normalizeStudySearch, resourcePath } from "@/lib/study";

const headers = ["Title", "University", "Scheme", "Branch", "Semester", "Subject", "Module", "Resource type", "Drive link", "Views", "Status", "Created", "Updated", "Actions"];
const actionLabels: Record<NoteAction, string> = { publish: "Publish", unpublish: "Unpublish", archive: "Archive", delete: "Delete", review: "Submit for review" };

function displayStatus(note: NoteRow) {
  if (note.status === "draft" && note.review_requested_at) return "In review";
  if (note.status === "published") return Date.parse(note.published_at) > Date.now() ? "Scheduled" : "Published";
  return note.status === "archived" ? "Archived" : "Draft";
}

export default function NotesTable() {
  const { role } = useCmsAccess();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const [search, setSearch] = useState("");
  const [draftSearch, setDraftSearch] = useState("");
  const [category, setCategory] = useState("");
  const [sorting, setSorting] = useState("updated_at:desc");
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<ConfirmDetails | null>(null);
  const client = useQueryClient();
  const [sort, direction] = sorting.split(":");
  useEffect(() => {
    const query = normalizeStudySearch(draftSearch);
    if (query === search) return;
    const timer = window.setTimeout(() => { setSearch(query); setPage(0); setSelected([]); }, 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch, search]);
  const result = useQuery({
    queryKey: ["cms-notes", page, search, status, category, sorting],
    queryFn: ({ signal }) => listCmsNotes({ page, search, status, category, sort: sort as NoteSort, asc: direction === "asc", signal }),
    staleTime: 0,
    gcTime: 0,
  });
  const categories = useQuery({ queryKey: cmsCategoryKey, queryFn: listNoteCategories });
  const action = useMutation({
    mutationFn: ({ ids, type }: { ids: string[]; type: NoteAction }) => changeNoteStatus(ids, type),
    onSuccess: () => {
      toast.success("Notes updated");
      setSelected([]);
      setPage(0);
      refreshNoteLists(client);
    },
    onError: (error) => toast.error(error.message),
  });

  const rows = result.data?.rows ?? [];
  const shownSelected = selected.filter((id) => rows.some((row) => row.id === id));
  const canPublish = role !== "contributor";
  const canDelete = role === "super_admin";

  function resetPage() {
    setPage(0);
    setSelected([]);
  }

  function apply(ids: string[], type: NoteAction) {
    const label = actionLabels[type];
    const run = () => action.mutate({ ids, type });
    if (type === "archive" || type === "delete" || type === "unpublish") {
      const count = `${ids.length} ${ids.length === 1 ? "note" : "notes"}`;
      setConfirm({
        title: `${label} ${count}?`, label, run, dangerous: type === "delete",
        description: type === "delete" ? "This permanently removes the selected Notes records." : "The selected resources will be removed from the public Notes portal.",
      });
    } else run();
  }

  return (
    <div className="space-y-5">
      <CmsHeading title="Notes" description="Manage study resources and review drafts." action={
        <Button asChild><Link to="/admin/notes/new"><Plus size={17} className="mr-2" aria-hidden="true" /> Add note</Link></Button>
      } />
      <div className={`${cmsPanel} grid gap-3 p-4 sm:grid-cols-2 xl:grid-cols-[minmax(240px,2fr)_1fr_1fr_1fr]`}>
        <form className="space-y-1.5" onSubmit={(event) => { event.preventDefault(); setSearch(normalizeStudySearch(draftSearch)); resetPage(); }}>
          <CmsField label="Search notes"><div className="relative">
            <Input type="search" aria-label="Search notes" className="pr-10" placeholder="Title, subject code, or branch" value={draftSearch}
              maxLength={120} onChange={(event) => setDraftSearch(event.target.value)} />
            <button aria-label="Run note search" type="submit" className="absolute inset-y-0 right-0 px-3 text-muted-foreground hover:text-foreground"><Search size={16} /></button>
          </div></CmsField>
        </form>
        <CmsField label="Status"><select className={cmsInput} value={status} onChange={(event) => { setParams(event.target.value ? { status: event.target.value } : {}); resetPage(); }}>
          <option value="">All statuses</option><option value="draft">Draft</option><option value="review">In review</option><option value="published">Published or scheduled</option><option value="archived">Archived</option>
        </select></CmsField>
        <CmsField label="Category"><select className={cmsInput} value={category} onChange={(event) => { setCategory(event.target.value); resetPage(); }}>
          <option value="">All categories</option>{categories.data?.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></CmsField>
        <CmsField label="Sort by"><select className={cmsInput} value={sorting} onChange={(event) => { setSorting(event.target.value); resetPage(); }}>
          <option value="updated_at:desc">Recently updated</option><option value="created_at:desc">Recently created</option><option value="title:asc">Title A–Z</option>
          <option value="view_count:desc">Most viewed</option>
        </select></CmsField>
      </div>
      {categories.error && <CmsError error={categories.error} retry={() => categories.refetch()} />}
      {shownSelected.length > 0 && (
        <div className={`${cmsPanel} flex flex-wrap items-center gap-2 p-3 text-sm`}>
          <span className="mr-2 font-medium">{shownSelected.length} selected</span>
          {canPublish ? (
            <>
              <Button variant="outline" size="sm" disabled={action.isPending} onClick={() => apply(shownSelected, "publish")}>Publish</Button>
              <Button variant="outline" size="sm" disabled={action.isPending} onClick={() => apply(shownSelected, "archive")}>Archive</Button>
              {canDelete && <Button variant="destructive" size="sm" disabled={action.isPending} onClick={() => apply(shownSelected, "delete")}>Delete</Button>}
            </>
          ) : <Button variant="outline" size="sm" disabled={action.isPending} onClick={() => apply(shownSelected, "review")}>Submit for review</Button>}
          <Button variant="ghost" size="sm" onClick={() => setSelected([])}>Clear</Button>
        </div>
      )}
      {result.isPending ? <CmsLoading /> : result.isError ? <CmsError error={result.error} retry={() => result.refetch()} /> : rows.length === 0 ? (
        <CmsEmpty title="No matching notes" detail="Adjust the filters or add a study resource." />
      ) : (
        <div className={`${cmsPanel} overflow-x-auto`} tabIndex={0} role="region" aria-label="Notes table">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="border-b bg-muted/60 text-xs font-semibold text-muted-foreground">
              <tr>
                <th scope="col" className="p-3"><input type="checkbox" aria-label="Select all notes on this page"
                  checked={shownSelected.length === rows.length} onChange={(event) => setSelected(event.target.checked ? rows.map((note) => note.id) : [])} /></th>
                {headers.map((header) => <th scope="col" key={header} className="whitespace-nowrap px-3 py-3">{header}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((note) => {
                const edit = `/admin/notes/edit/${note.id}`;
                return (
                  <tr key={note.id} className="hover:bg-muted/30">
                    <td className="p-3"><input type="checkbox" aria-label={`Select ${note.title}`} checked={shownSelected.includes(note.id)}
                      onChange={(event) => setSelected(event.target.checked ? [...shownSelected, note.id] : shownSelected.filter((id) => id !== note.id))} /></td>
                    <th scope="row" className="min-w-52 p-3 font-semibold"><Link to={edit} className="hover:underline">{note.title}</Link></th>
                    {[note.university_name, note.scheme_name, note.branch_name, note.semester_number && `S${note.semester_number}`, note.subject_code, note.module_number,
                      note.category_name, note.external_url ? "Added" : "Missing", note.view_count.toLocaleString()].map((value, index) => (
                      <td key={index} className="max-w-48 px-3 py-3">{value ?? "—"}</td>
                    ))}
                    <td className="whitespace-nowrap px-3 py-3"><Badge variant={note.status === "published" ? "default" : "secondary"}>{displayStatus(note)}</Badge></td>
                    <td className="whitespace-nowrap px-3 py-3">{cmsDate(note.created_at)}</td>
                    <td className="whitespace-nowrap px-3 py-3">{cmsDate(note.updated_at)}</td>
                    <td className="px-3 py-3">
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild><Button size="icon" variant="ghost" aria-label={`Actions for ${note.title}`} disabled={action.isPending}><MoreHorizontal size={19} /></Button></DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          {(role !== "contributor" || note.status === "draft") && <DropdownMenuItem asChild><Link to={edit}>Edit</Link></DropdownMenuItem>}
                          <DropdownMenuItem asChild><Link to={`${edit}?preview=1`}>Preview</Link></DropdownMenuItem>
                          {displayStatus(note) === "Published" && <DropdownMenuItem asChild><Link to={resourcePath(note.slug)} target="_blank" rel="noopener noreferrer">Open public page</Link></DropdownMenuItem>}
                          <DropdownMenuItem asChild><Link to={`/admin/notes/new?duplicate=${note.id}`}>Duplicate metadata</Link></DropdownMenuItem>
                          {canPublish && <DropdownMenuItem onSelect={() => apply([note.id], note.status === "published" ? "unpublish" : "publish")}>
                            {note.status === "published" ? "Unpublish" : "Publish"}
                          </DropdownMenuItem>}
                          {canPublish && note.status !== "archived" && <DropdownMenuItem onSelect={() => apply([note.id], "archive")}>Archive</DropdownMenuItem>}
                          {!canPublish && note.status === "draft" && <DropdownMenuItem onSelect={() => apply([note.id], "review")}>Submit for review</DropdownMenuItem>}
                          {canDelete && <DropdownMenuItem className="text-destructive" onSelect={() => apply([note.id], "delete")}>Delete</DropdownMenuItem>}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {result.data && <CmsPager page={page} hasNext={(page + 1) * cmsPageSize < result.data.count}
        label={`${result.data.count.toLocaleString()} notes · Page ${page + 1}`} setPage={(next) => { setPage(next); setSelected([]); }} />}
      <CmsConfirm details={confirm} close={() => setConfirm(null)} />
    </div>
  );
}
