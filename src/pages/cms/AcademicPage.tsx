import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Edit, Link2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { CmsConfirm, CmsEmpty, CmsError, CmsField, CmsHeading, CmsLoading, CmsPager, cmsInput, cmsPanel, type ConfirmDetails } from "@/components/cms/CmsControls";
import CurriculumFields from "@/components/cms/CurriculumFields";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cmsCategoryKey, cmsPageSize, cmsSlug, deleteAcademic, getAcademicParents, getSubjectCurricula, listAcademic, saveAcademic, type AcademicRecord, type AcademicTable } from "@/lib/cmsApi";
import { studyCategories, type StudyFilter } from "@/lib/study";
import { useCurriculumScope } from "@/lib/studyApi";

type Parent = { table: AcademicTable; field: keyof AcademicRecord; label: string };
const settings: Partial<Record<AcademicTable, { title: string; singular: string; parent?: Parent }>> = {
  universities: { title: "Universities", singular: "university" },
  schemes: { title: "Schemes", singular: "scheme", parent: { table: "universities", field: "university_id", label: "University" } },
  courses: { title: "Courses", singular: "course", parent: { table: "schemes", field: "scheme_id", label: "Scheme" } },
  branches: { title: "Branches", singular: "branch", parent: { table: "courses", field: "course_id", label: "Course" } },
  semesters: { title: "Semesters", singular: "semester", parent: { table: "branches", field: "branch_id", label: "Branch" } },
  subjects: { title: "Subjects", singular: "subject", parent: { table: "universities", field: "university_id", label: "University" } },
  modules: { title: "Modules", singular: "module", parent: { table: "subjects", field: "subject_id", label: "Subject" } },
  note_categories: { title: "Resource categories", singular: "category" },
};

function Assignments({ subject, close }: { subject: AcademicRecord; close: () => void }) {
  const client = useQueryClient();
  const [filters, setFilters] = useState<StudyFilter>({});
  const [confirm, setConfirm] = useState<ConfirmDetails | null>(null);
  const scope = useCurriculumScope(filters, "semester");
  const assignments = useQuery({ queryKey: ["cms-subject-curricula", subject.id], queryFn: () => getSubjectCurricula(subject.id) });
  const change = useMutation({
    mutationFn: (remove?: string) => remove ? deleteAcademic("curriculum_subjects", remove)
      : saveAcademic("curriculum_subjects", { subject_id: subject.id, semester_id: scope.data.semester_id }),
    onSuccess: () => {
      toast.success("Curriculum assignments updated");
      void client.invalidateQueries({ queryKey: ["cms-subject-curricula", subject.id] });
      void client.invalidateQueries({ queryKey: ["study-scope"] });
      void client.invalidateQueries({ queryKey: ["study-options"] });
    },
    onError: (error) => toast.error(error.message),
  });
  const available = scope.data?.university_id === subject.university_id && scope.data?.semester_id;
  return <Dialog open onOpenChange={(open) => { if (!open) close(); }}>
    <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader><DialogTitle>Curricula for {subject.name}</DialogTitle><DialogDescription>Assign this subject to each semester where it is taught.</DialogDescription></DialogHeader>
      <CurriculumFields value={filters} onChange={setFilters} through="semester" />
      {scope.data && !available && <p role="alert" className="text-sm text-destructive">Choose a semester from the subject’s university.</p>}
      {scope.error && <CmsError error={scope.error} />}
      <Button className="justify-self-start" disabled={!available || change.isPending} onClick={() => change.mutate()}>Assign subject</Button>
      {assignments.isPending ? <CmsLoading /> : assignments.isError ? <CmsError error={assignments.error} /> : assignments.data.length === 0 ? (
        <p className="text-sm text-muted-foreground">This subject has no curriculum assignments.</p>
      ) : <ul className="divide-y divide-border rounded-lg border border-border">
        {assignments.data.map((item) => <li key={item.curriculum_id} className="flex items-center justify-between gap-3 p-3 text-sm">
          <span>{item.course_name} · {item.scheme_name} · {item.branch_name} · S{item.semester_number}</span>
          <Button variant="ghost" size="sm" disabled={change.isPending} onClick={() => setConfirm({
            title: "Remove curriculum assignment?", description: "Notes that use this assignment must be moved or archived and reassigned first.",
            label: "Remove", dangerous: true, run: () => change.mutate(item.curriculum_id),
          })}>Remove</Button>
        </li>)}
      </ul>}
      <CmsConfirm details={confirm} close={() => setConfirm(null)} />
    </DialogContent>
  </Dialog>;
}

export default function AcademicPage({ table }: { table: AcademicTable }) {
  const config = settings[table];
  const parent = config.parent;
  const client = useQueryClient();
  const [page, setPage] = useState(0);
  const [search, setSearch] = useState("");
  const [parentFilter, setParentFilter] = useState("");
  const [edit, setEdit] = useState<Partial<AcademicRecord> | null>(null);
  const [confirm, setConfirm] = useState<ConfirmDetails | null>(null);
  const [assign, setAssign] = useState<AcademicRecord | null>(null);
  const rows = useQuery({
    queryKey: ["cms-academic", table, page, search, parentFilter],
    queryFn: () => listAcademic(table, parent && { field: parent.field, id: parentFilter }, page, search),
  });
  const parents = useQuery({
    queryKey: ["cms-academic-options", parent?.table],
    queryFn: () => getAcademicParents(parent.table),
    enabled: Boolean(parent),
  });
  const mutation = useMutation({
    mutationFn: () => {
      const { id, ...value } = edit;
      if (id && parent) delete value[parent.field];
      if (value.slug !== undefined) value.slug = cmsSlug(value.slug || value.name);
      if (value.code) value.code = value.code.trim().toUpperCase();
      return saveAcademic(table, value, id);
    },
    onSuccess: () => {
      toast.success("Academic record updated");
      setEdit(null);
      void client.invalidateQueries({ queryKey: ["cms-academic"] });
      void client.invalidateQueries({ queryKey: ["cms-academic-options"] });
      void client.invalidateQueries({ queryKey: ["study-options"] });
      void client.invalidateQueries({ queryKey: ["study-scope"] });
      void client.invalidateQueries({ queryKey: cmsCategoryKey });
      void client.invalidateQueries({ queryKey: ["study-modules"] });
      void client.invalidateQueries({ queryKey: ["cms-activity"] });
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => deleteAcademic(table, id),
    onSuccess: () => {
      toast.success("Academic record deleted");
      setPage(0);
      void client.invalidateQueries({ queryKey: ["cms-academic"] });
      void client.invalidateQueries({ queryKey: ["cms-academic-options"] });
      void client.invalidateQueries({ queryKey: ["study-options"] });
      void client.invalidateQueries({ queryKey: ["study-scope"] });
      void client.invalidateQueries({ queryKey: ["study-modules"] });
      void client.invalidateQueries({ queryKey: cmsCategoryKey });
      void client.invalidateQueries({ queryKey: ["cms-activity"] });
    },
    onError: (error) => toast.error(error.message),
  });

  function open(record?: AcademicRecord) {
    mutation.reset();
    if (record) {
      const fields = ["id", "name", "slug", "abbreviation", "code", "description", "number", "kind", parent?.field].filter(Boolean);
      setEdit(Object.fromEntries(fields.filter((field) => field in record).map((field) => [field, record[field]])));
      return;
    }
    setEdit({
      ...(table === "semesters" ? { number: 1 } : { name: "" }),
      ...(!["semesters", "modules"].includes(table) ? { slug: "" } : {}),
      ...(table === "modules" ? { number: 1 } : {}),
      ...(table === "note_categories" ? { kind: "notes" } : {}),
      ...(parent ? { [parent.field]: parentFilter } : {}),
    });
  }

  const allRows = rows.data ?? [];
  return <div className="space-y-5">
    <CmsHeading title={config.title} description={table === "subjects" ? "Create reusable subjects and assign them to curricula." : undefined}
      action={<Button onClick={() => open()}><Plus size={16} className="mr-2" /> Add {config.singular}</Button>} />
    <div className={`${cmsPanel} grid gap-3 p-4 sm:grid-cols-2`}>
      {table !== "semesters" && <CmsField label={`Search ${config.title.toLowerCase()}`}><Input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setPage(0); }} /></CmsField>}
      {parent && <CmsField label={parent.label}><select className={cmsInput} value={parentFilter} onChange={(event) => { setParentFilter(event.target.value); setPage(0); }}>
        <option value="">All</option>{parents.data?.map((item) => <option value={item.id} key={item.id}>{item.label}</option>)}
      </select></CmsField>}
    </div>
    {parents.error && <CmsError error={parents.error} retry={() => parents.refetch()} />}
    {rows.isPending ? <CmsLoading /> : rows.isError ? <CmsError error={rows.error} retry={() => rows.refetch()} /> : allRows.length === 0 ? <CmsEmpty title="No academic records match" /> : (
      <div className={`${cmsPanel} overflow-x-auto`}>
        <table className="w-full text-left text-sm">
          <thead className="border-b bg-muted/60 text-xs uppercase text-muted-foreground"><tr>
            <th scope="col" className="p-4">Name</th>
            {parent && <th scope="col" className="p-4">{parent.label}</th>}
            <th scope="col" className="p-4 text-right">Actions</th>
          </tr></thead>
          <tbody className="divide-y">{allRows.slice(0, cmsPageSize).map((record) => <tr key={record.id}>
            <th scope="row" className="p-4 text-left font-medium">
              {table === "semesters" ? `S${record.number}` : table === "modules" ? `Module ${record.number} · ${record.name}` : record.name}
              {(record.code || record.abbreviation || record.slug) && <p className="mt-1 text-xs font-normal text-muted-foreground">{record.code || record.abbreviation || record.slug}</p>}
            </th>
            {parent && <td className="p-4 text-muted-foreground">{parents.data?.find((item) => item.id === record[parent.field])?.label ?? "—"}</td>}
            <td className="p-4 text-right"><div className="flex justify-end gap-1">
              {table === "subjects" && <Button variant="outline" size="sm" onClick={() => setAssign(record)}><Link2 size={14} className="mr-1" /> Curricula</Button>}
              <Button variant="ghost" size="icon" aria-label={`Edit ${record.name || record.number}`} onClick={() => open(record)}><Edit size={15} /></Button>
              <Button variant="ghost" size="icon" aria-label={`Delete ${record.name || record.number}`} onClick={() => setConfirm({
                title: `Delete ${config.singular}?`, label: "Delete", dangerous: true,
                description: "Dependent academic records and notes will prevent this deletion.", run: () => remove.mutate(record.id),
              })}><Trash2 size={15} className="text-destructive" /></Button>
            </div></td>
          </tr>)}</tbody>
        </table>
      </div>
    )}
    <CmsPager page={page} hasNext={allRows.length > cmsPageSize} setPage={setPage} />
    {assign && <Assignments subject={assign} close={() => setAssign(null)} />}
    <CmsConfirm details={confirm} close={() => setConfirm(null)} />
    <Dialog open={Boolean(edit)} onOpenChange={(open) => { if (!open && !mutation.isPending) setEdit(null); }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{edit?.id ? "Edit" : "Add"} {config.singular}</DialogTitle><DialogDescription>{config.title}</DialogDescription></DialogHeader>
        {edit && <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); mutation.mutate(); }}>
          {parent && <CmsField label={parent.label}><select className={cmsInput} required disabled={Boolean(edit.id)} value={edit[parent.field] || ""}
            onChange={(event) => setEdit({ ...edit, [parent.field]: event.target.value })}>
            <option value="">Select {parent.label.toLowerCase()}</option>{parents.data?.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select></CmsField>}
          {table !== "semesters" && <CmsField label="Name"><Input required maxLength={table === "subjects" || table === "modules" ? 200 : 100} value={edit.name || ""} onChange={(event) => setEdit({ ...edit, name: event.target.value })} /></CmsField>}
          {edit.slug !== undefined && <CmsField label="URL slug"><Input maxLength={120} value={edit.slug} placeholder={cmsSlug(edit.name || "")} onChange={(event) => setEdit({ ...edit, slug: event.target.value })} /></CmsField>}
          {edit.number !== undefined && <CmsField label="Number"><Input type="number" required min={1} max={table === "modules" ? 30 : 16}
            value={edit.number} onChange={(event) => setEdit({ ...edit, number: event.target.valueAsNumber })} /></CmsField>}
          {table === "universities" && <CmsField label="Abbreviation"><Input required maxLength={24} value={edit.abbreviation || ""} onChange={(event) => setEdit({ ...edit, abbreviation: event.target.value })} /></CmsField>}
          {table === "subjects" && <>
            <CmsField label="Subject code"><Input required maxLength={40} value={edit.code || ""} onChange={(event) => setEdit({ ...edit, code: event.target.value })} /></CmsField>
            <CmsField label="Description"><Textarea maxLength={4000} value={edit.description || ""} onChange={(event) => setEdit({ ...edit, description: event.target.value })} /></CmsField>
          </>}
          {table === "note_categories" && <CmsField label="Category group"><select className={cmsInput} value={edit.kind} onChange={(event) => setEdit({ ...edit, kind: event.target.value })}>
            {studyCategories.map(([kind, label]) => <option key={kind} value={kind}>{label}</option>)}
          </select></CmsField>}
          {mutation.error && <CmsError error={mutation.error} />}
          <Button disabled={mutation.isPending} type="submit">{mutation.isPending ? "Saving…" : "Save record"}</Button>
        </form>}
      </DialogContent>
    </Dialog>
  </div>;
}
