import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CmsError, CmsField, cmsInput } from "@/components/cms/CmsControls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { addNoteSubject, cmsCurriculumOptionsKey, getCmsCurriculumOptions, type CmsCurriculum, type CmsCurriculumOption } from "@/lib/cmsApi";

export default function AddNoteSubject({ scope, onSave, close }: {
  scope: CmsCurriculum;
  onSave: (university: string, subject: CmsCurriculumOption) => void;
  close: () => void;
}) {
  const [university, setUniversity] = useState(scope.university ?? "");
  const [subject, setSubject] = useState("");
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const universities = useQuery({
    queryKey: cmsCurriculumOptionsKey("university"),
    queryFn: ({ signal }) => getCmsCurriculumOptions("university", undefined, signal),
    enabled: !scope.university, retry: false,
  });
  const subjects = useQuery({
    queryKey: cmsCurriculumOptionsKey("university_subject", university),
    queryFn: ({ signal }) => getCmsCurriculumOptions("university_subject", university, signal),
    enabled: Boolean(university), retry: false,
  });
  const save = useMutation({
    mutationFn: () => addNoteSubject({ university, semester: scope.semester, subject, name, code }),
    onSuccess: (record) => onSave(university, record),
  });

  return <Dialog open onOpenChange={(open) => { if (!open && !save.isPending) close(); }}>
    <DialogContent className="max-h-[88dvh] overflow-y-auto">
      <DialogHeader>
        <DialogTitle>Add subject</DialogTitle>
        <DialogDescription>{scope.semester ? "Create a subject or assign a shared subject to this semester." : "Choose a university and create or select a subject."}</DialogDescription>
      </DialogHeader>
      <form onSubmit={(event) => { event.preventDefault(); save.mutate(); }}>
        <fieldset className="space-y-3" disabled={save.isPending}>
          {!scope.university && <CmsField label="University"><select className={cmsInput} required value={university}
            onChange={(event) => { setUniversity(event.target.value); setSubject(""); }}>
            <option value="">Select university</option>
            {universities.data?.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
          </select></CmsField>}
          {subjects.data?.length > 0 && <CmsField label="Existing subject"><select className={cmsInput} value={subject} onChange={(event) => setSubject(event.target.value)}>
            <option value="">Create a new subject</option>
            {subjects.data.map((option) => <option key={option.id} value={option.id}>{option.label} ({option.code})</option>)}
          </select></CmsField>}
          {!subject && <>
            <CmsField label="Subject name"><Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></CmsField>
            <CmsField label="Subject code"><Input required maxLength={40} value={code} onChange={(event) => setCode(event.target.value)} /></CmsField>
          </>}
          {universities.error && <CmsError error={universities.error} retry={() => universities.refetch()} />}
          {subjects.error && <CmsError error={subjects.error} retry={() => subjects.refetch()} />}
          {save.error && <CmsError error={save.error} />}
          <Button type="submit" disabled={!university || save.isPending}>{save.isPending ? "Saving…" : "Save subject"}</Button>
        </fieldset>
      </form>
    </DialogContent>
  </Dialog>;
}
