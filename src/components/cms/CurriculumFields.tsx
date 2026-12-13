import { useQuery } from "@tanstack/react-query";
import { CmsError, CmsField, cmsInput } from "@/components/cms/CmsControls";
import { cmsCurriculumOptionsKey, getCmsCurriculumOptions, type CmsCurriculum, type CmsCurriculumOption } from "@/lib/cmsApi";
import { studyLevels, type StudyLevel } from "@/lib/study";

type ChangeCurriculum = (scope: CmsCurriculum, selected?: CmsCurriculumOption) => void;

export default function CurriculumFields({ value, onChange, through = "subject" }: {
  value: CmsCurriculum; onChange: ChangeCurriculum; through?: "subject" | "semester";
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
  value: CmsCurriculum; onChange: ChangeCurriculum; level: StudyLevel; index: number;
}) {
  const subjectAtUniversity = level === "subject" && !value.semester;
  const optionLevel = subjectAtUniversity ? "university_subject" : level;
  const parent = subjectAtUniversity ? value.university : value[studyLevels[index - 1]];
  const enabled = index === 0 || Boolean(parent);
  const query = useQuery({
    queryKey: cmsCurriculumOptionsKey(optionLevel, parent),
    queryFn: ({ signal }) => getCmsCurriculumOptions(optionLevel, parent, signal), enabled, retry: false,
  });
  const options = query.data ?? [];

  function change(id: string) {
    const scope: CmsCurriculum = {};
    for (const key of studyLevels.slice(0, index)) {
      if (value[key]) scope[key] = value[key];
    }
    if (id) scope[level] = id;
    onChange(scope, options.find((option) => option.id === id));
  }

  return (
    <div className="min-w-0 space-y-2">
      <CmsField label={level[0].toUpperCase() + level.slice(1)}>
        <select className={cmsInput} value={value[level] || ""} disabled={!enabled || (!value[level] && options.length === 0)}
          onChange={(event) => change(event.target.value)}>
          <option value="">{query.isError ? "Options unavailable" : enabled && query.isPending ? "Loading…" : `No ${level}`}</option>
          {value[level] && !options.some((item) => item.id === value[level]) && <option value={value[level]}>Current {level}</option>}
          {options.map((item) => <option key={item.id} value={item.id}>{item.label}{item.code ? ` (${item.code})` : ""}</option>)}
        </select>
      </CmsField>
      {query.error && <CmsError error={query.error} retry={() => query.refetch()} />}
    </div>
  );
}
