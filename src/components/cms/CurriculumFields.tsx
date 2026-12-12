import { useQuery } from "@tanstack/react-query";
import { CmsField, cmsInput } from "@/components/cms/CmsControls";
import { studyLevels, type StudyFilter } from "@/lib/study";
import { getStudyOptions } from "@/lib/studyApi";

export default function CurriculumFields({ value, onChange, through = "subject" }: {
  value: StudyFilter; onChange: (filters: StudyFilter) => void; through?: "subject" | "semester";
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {studyLevels.slice(0, studyLevels.indexOf(through) + 1).map((level, index) => (
        <CurriculumField key={level} level={level} index={index} value={value} onChange={onChange} />
      ))}
    </div>
  );
}

function CurriculumField({ value, onChange, level, index }: {
  value: StudyFilter; onChange: (filters: StudyFilter) => void; level: keyof StudyFilter; index: number;
}) {
  const parents = Object.fromEntries(studyLevels.slice(0, index).map((key) => [key, value[key]]));
  const enabled = Object.values(parents).every(Boolean);
  const query = useQuery({
    queryKey: ["study-options", level, parents], queryFn: () => getStudyOptions(parents, level), enabled, retry: false,
  });
  return (
    <CmsField label={level === "subject" ? "Subject name" : level[0].toUpperCase() + level.slice(1)}>
      <select className={cmsInput} value={value[level] || ""} disabled={!enabled || !query.data?.length}
        onChange={(event) => onChange({ ...parents, ...(event.target.value ? { [level]: event.target.value } : {}) })}>
        <option value="">{query.isError ? "Options unavailable" : enabled && query.isPending ? "Loading…" : enabled && !query.data?.length ? "No entries available" : `Select ${level}`}</option>
        {query.data?.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    </CmsField>
  );
}
