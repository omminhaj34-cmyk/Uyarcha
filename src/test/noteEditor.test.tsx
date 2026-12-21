import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { CmsAccessContext } from "@/lib/cmsAccess";
import { changeNoteStatus } from "@/lib/cmsApi";
import type * as CmsApi from "@/lib/cmsApi";
import type * as StudyApi from "@/lib/studyApi";
import { noteSchema } from "@/lib/validations/note";
import NoteEditor from "@/pages/cms/NoteEditor";

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), options: vi.fn(), getNote: vi.fn() }));
vi.mock("@/lib/supabase", () => ({ supabase: { rpc: mocks.rpc } }));
vi.mock("@/lib/cmsApi", async (importOriginal) => ({
  ...await importOriginal<typeof CmsApi>(),
  getCmsNote: mocks.getNote,
  getCmsCurriculumOptions: mocks.options,
  listNoteCategories: async () => [{ id: "category", name: "Notes", slug: "notes", kind: "notes" }],
  getSubjectCurricula: async () => [],
}));
vi.mock("@/lib/studyApi", async (importOriginal) => ({
  ...await importOriginal<typeof StudyApi>(),
  useStudyModules: () => ({ data: [], isPending: false }),
}));
vi.mock("react-quill-new", () => ({
  default: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => (
    <textarea aria-label="Rich text content" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

const drive = "https://drive.google.com/file/d/TestEditorFile/view";
const option = (id: string, label: string) => ({ id, label, code: null, curriculum_id: null });
const subject = { id: "math", label: "Engineering Mathematics", code: "MAT101", curriculum_id: "placement" };

beforeEach(() => {
  vi.clearAllMocks();
  mocks.options.mockImplementation(async (level, parent) => {
    if (level === "university") return [option("ktu", "KTU"), option("other", "Other University")];
    if (level === "scheme" && parent === "ktu") return [option("2024", "2024")];
    if (level === "course" && parent === "2024") return [option("btech", "B.Tech")];
    if (level === "branch" && parent === "btech") return [option("cse", "Computer Science")];
    if (level === "semester" && parent === "cse") return [option("s1", "S1")];
    return [];
  });
  mocks.rpc.mockImplementation((name) => name === "cms_add_note_subject"
    ? { single: async () => ({ data: subject, error: null }) }
    : Promise.resolve({ data: "new-note", error: null }));
});

function openEditor(path = "/admin/notes/new") {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<CmsAccessContext.Provider value={{ id: "editor", email: "editor@example.test", role: "editor", signOut: async () => {} }}>
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/notes/new" element={<NoteEditor />} />
          <Route path="/admin/notes/edit/:id" element={<NoteEditor />} />
          <Route path="/admin/notes" element={<h1>Notes table</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  </CmsAccessContext.Provider>);
}

async function fillEssentials(content = "<p>Worked examples</p>", title = "Linear algebra study guide") {
  fireEvent.change(screen.getByLabelText("Note title *"), { target: { value: title } });
  fireEvent.change(screen.getByLabelText("Short description *"), { target: { value: "Practice linear transformations" } });
  fireEvent.change(await screen.findByLabelText("Rich text content", { selector: "textarea" }), { target: { value: content } });
  fireEvent.change(screen.getByLabelText("Google Drive resource link *"), { target: { value: drive } });
}

it("publishes with only essential fields and begins with optional sections collapsed", async () => {
  openEditor();
  for (const label of ["Additional Information", "Academic Information", "Advanced SEO Settings"]) {
    expect(screen.getByText(label).closest("details")).not.toHaveAttribute("open");
  }
  await fillEssentials();
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByRole("heading", { name: "Notes table" })).toBeVisible();
  expect(mocks.rpc).toHaveBeenCalledWith("cms_save_note", expect.objectContaining({ p_curricula: [], p_note: expect.objectContaining({
    title: "Linear algebra study guide", description: "Practice linear transformations", content: "<p>Worked examples</p>",
    external_url: drive, status: "published", published_at: null, subject_id: null, primary_curriculum_id: null,
    is_featured: false, allow_index: true,
  }) }));
  expect(mocks.rpc.mock.calls[0][1].p_note).not.toHaveProperty("category_id");
  expect(mocks.rpc.mock.calls[0][1].p_note).not.toHaveProperty("slug");
});

it("validates the four required fields without any metadata keys", () => {
  expect(noteSchema.parse({ title: "Study guide", description: "Practice examples", content: "<p>Worked examples</p>", external_url: drive }))
    .toMatchObject({ og_image: null, canonical_url: null, tags: [], external_url: drive });
});

it("schedules a note with the four required fields and a future time", async () => {
  openEditor();
  await fillEssentials();
  const future = new Date(Date.now() + 86_400_000);
  const local = new Date(future.valueOf() - future.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  fireEvent.change(screen.getByLabelText("Schedule publication"), { target: { value: local } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  await screen.findByRole("heading", { name: "Notes table" });
  const payload = mocks.rpc.mock.calls[0][1].p_note;
  expect(payload).toMatchObject({ status: "published", published_at: new Date(local).toISOString() });
  expect(payload).not.toHaveProperty("distribution_rights");
  expect(payload).not.toHaveProperty("category_id");
});

it.each([
  ["LINEAR Algebra 101", "linear-algebra-101"],
  ["Crème brûlée Ａ & Résumé!", "creme-brulee-a-resume"],
  ["മലയാളം പഠന കുറിപ്പുകൾ", "note"],
  ["✨ / ???", "note"],
  ["CON", "con-note"],
])("previews a valid proposed path and omits the blank slug for %s", async (title, slug) => {
  openEditor();
  await fillEssentials(undefined, title);
  fireEvent.click(screen.getByText("Advanced SEO Settings"));
  fireEvent.change(screen.getByLabelText("URL slug"), { target: { value: " \u00a0  " } });
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText(`/notes/resource/${slug}/`)).toBeVisible();
  expect(mocks.rpc).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
  expect(await screen.findByRole("heading", { name: "Notes table" })).toBeVisible();
  expect(mocks.rpc.mock.calls[0][1].p_note).toMatchObject({ title, status: "draft" });
  expect(mocks.rpc.mock.calls[0][1].p_note).not.toHaveProperty("slug");
});

it("validates a custom slug before sending it and submits a valid trimmed override", async () => {
  openEditor();
  await fillEssentials();
  fireEvent.click(screen.getByText("Advanced SEO Settings"));
  const slugField = screen.getByLabelText("URL slug");
  fireEvent.change(slugField, { target: { value: "Bad__Slug!" } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Use up to 120 lowercase letters and numbers");
  expect(mocks.rpc).not.toHaveBeenCalled();
  fireEvent.change(slugField, { target: { value: "  custom-study-guide-26  " } });
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  await screen.findByRole("heading", { name: "Notes table" });
  expect(mocks.rpc.mock.calls[0][1].p_note).toMatchObject({ status: "published", slug: "custom-study-guide-26" });
});

it.each([
  { code: "23514", message: "Publishing requires distribution rights" },
  { code: "23514", message: 'value for domain public.cms_slug violates check constraint "cms_slug_check"' },
  { code: "23502", message: 'null value in column "subject_id" of relation "notes" violates not-null constraint' },
])("explains the database update for a legacy RPC failure ($code)", async (error) => {
  mocks.rpc.mockResolvedValueOnce({ data: null, error });
  openEditor();
  await fillEssentials();
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  const message = await screen.findByRole("alert");
  expect(message).toHaveTextContent("The Notes database still uses older validation rules.");
  expect(message).not.toHaveTextContent(error.message);
});

it("explains the database update when the legacy action RPC requests rights", async () => {
  mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "Each published note needs a Google Drive link and distribution rights" } });
  await expect(changeNoteStatus(["test-note"], "publish")).rejects.toThrow("Apply the pending Notes migrations and try again.");
});

it("keeps the published slug read-only when the title changes", async () => {
  mocks.getNote.mockResolvedValue({
    note: { id: "published-note", title: "Original title", slug: "original-title", description: "Public study material",
      content: "<p>Worked examples</p>", tags: [], status: "published", external_url: drive, published_at: "2026-12-12T00:00:00Z",
      updated_at: "2026-12-13T00:00:00Z" },
    curriculum: {}, subjectCode: null, placements: [],
  });
  openEditor("/admin/notes/edit/published-note");
  fireEvent.click(await screen.findByText("Advanced SEO Settings"));
  expect(screen.getByLabelText("URL slug")).toHaveAttribute("readonly");
  fireEvent.change(screen.getByLabelText("Note title *"), { target: { value: "Revised title" } });
  fireEvent.click(screen.getByRole("button", { name: "Preview" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("/notes/resource/original-title/")).toBeVisible();
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await screen.findByRole("heading", { name: "Notes table" });
  expect(mocks.rpc.mock.calls[0][1].p_note).toMatchObject({ title: "Revised title", slug: "original-title", status: "published" });
});

it("cascades curriculum choices, adds a subject in place, and preserves the note", async () => {
  openEditor();
  await fillEssentials();
  fireEvent.click(screen.getByText("Academic Information"));
  for (const [label, name, value] of [["University", "KTU", "ktu"], ["Scheme", "2024", "2024"], ["Course", "B.Tech", "btech"],
    ["Branch", "Computer Science", "cse"], ["Semester", "S1", "s1"]]) {
    await screen.findByRole("option", { name });
    fireEvent.change(screen.getByLabelText(label, { selector: "select" }), { target: { value } });
  }
  fireEvent.click(screen.getByRole("button", { name: "Add Subject" }));
  const dialog = screen.getByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("Subject name"), { target: { value: subject.label } });
  fireEvent.change(within(dialog).getByLabelText("Subject code"), { target: { value: "mat101" } });
  mocks.options.mockImplementation(async (level, parent) => level === "subject" && parent === "s1" ? [subject] : []);
  fireEvent.click(within(dialog).getByRole("button", { name: "Save subject" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(screen.getByLabelText("Subject code")).toHaveValue("MAT101");
  expect(screen.getByLabelText("Short description *")).toHaveValue("Practice linear transformations");
  expect(screen.getByLabelText("Rich text content", { selector: "textarea" })).toHaveValue("<p>Worked examples</p>");
  await screen.findByRole("option", { name: "Notes" });
  fireEvent.change(screen.getByLabelText("Resource type"), { target: { value: "category" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
  expect(await screen.findByRole("heading", { name: "Notes table" })).toBeVisible();
  expect(mocks.rpc).toHaveBeenCalledWith("cms_add_note_subject", expect.objectContaining({ p_university: "ktu", p_semester: "s1", p_name: subject.label }));
  expect(mocks.rpc).toHaveBeenCalledWith("cms_save_note", expect.objectContaining({ p_note: expect.objectContaining({
    title: "Linear algebra study guide", subject_id: "math", primary_curriculum_id: "placement", category_id: "category", status: "draft",
  }) }));
});

it("opens and previews an uncategorised draft, sanitizes HTML, and retains the edit version", async () => {
  mocks.getNote.mockResolvedValue({
    note: { id: "saved-draft", title: "Prior study guide", slug: "prior-study-guide", description: "An existing draft",
      content: '<p>Valid material <img src="/image.png" onerror="bad()"></p><script>bad()</script>',
      tags: [], status: "draft", external_url: drive, published_at: null, updated_at: "2026-12-13T00:00:00Z" },
    curriculum: {}, subjectCode: null, placements: [],
  });
  openEditor("/admin/notes/edit/saved-draft?preview=1");
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("Valid material")).toBeVisible();
  expect(dialog.querySelector("script, [onerror]")).toBeNull();
  expect(within(dialog).getByRole("link", { name: "External download" })).toHaveAttribute("target", "_blank");
  fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
  fireEvent.change(screen.getByLabelText("Note title *"), { target: { value: "Updated study guide" } });
  fireEvent.click(screen.getByRole("button", { name: "Save Draft" }));
  await screen.findByRole("heading", { name: "Notes table" });
  expect(mocks.rpc).toHaveBeenCalledWith("cms_save_note", expect.objectContaining({ p_expected: "2026-12-13T00:00:00Z",
    p_note: expect.objectContaining({ id: "saved-draft", title: "Updated study guide", slug: "prior-study-guide", status: "draft" }),
  }));
});

it("rejects empty rich text before calling the API", async () => {
  openEditor();
  await fillEssentials("<p>&nbsp;<br></p><script>bad()</script>");
  fireEvent.click(screen.getByRole("button", { name: "Publish" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Enter rich text content.");
  expect(mocks.rpc).not.toHaveBeenCalled();
});
const oversizedNoteHtml =
  "<p>" + "a".repeat(500_001) + "</p>";

const nestedNoteHtml =
  "<div>".repeat(110) +
  "Nested study content" +
  "</div>".repeat(110);

function mockStoredNote(content: string) {
  mocks.getNote.mockResolvedValue({
    note: {
      id: "protected-note",
      title: "Stored study guide",
      slug: "stored-study-guide",
      description: "Existing study material",
      content,
      tags: [],
      status: "draft",
      external_url: drive,
      published_at: null,
      updated_at: "2026-12-13T00:00:00Z",
    },
    curriculum: {},
    subjectCode: null,
    placements: [],
  });
}

it("rejects oversized content when saving a draft", async () => {
  openEditor();

  await fillEssentials(oversizedNoteHtml);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  );

  expect(
    await screen.findByRole("alert")
  ).toHaveTextContent("too large");

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("rejects excessively nested content when publishing", async () => {
  openEditor();

  await fillEssentials(nestedNoteHtml);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Publish",
    })
  );

  expect(
    await screen.findByRole("alert")
  ).toHaveTextContent("nested");

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("preserves unsaved content after validation failure", async () => {
  openEditor();

  await fillEssentials(
    oversizedNoteHtml,
    "Unsaved engineering note"
  );

  fireEvent.click(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  );

  await screen.findByRole("alert");

  expect(
    screen.getByLabelText("Note title *")
  ).toHaveValue("Unsaved engineering note");

  expect(
    screen.getByLabelText(
      "Rich text content",
      { selector: "textarea" }
    )
  ).toHaveValue(oversizedNoteHtml);

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("allows saving after invalid content is corrected", async () => {
  openEditor();

  await fillEssentials(oversizedNoteHtml);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  );

  await screen.findByRole("alert");

  expect(mocks.rpc).not.toHaveBeenCalled();

  fireEvent.change(
    screen.getByLabelText(
      "Rich text content",
      { selector: "textarea" }
    ),
    {
      target: {
        value: "<p>Corrected study content.</p>",
      },
    }
  );

  fireEvent.click(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  );

  await screen.findByRole("heading", {
    name: "Notes table",
  });

  expect(mocks.rpc).toHaveBeenCalledTimes(1);

  expect(mocks.rpc).toHaveBeenCalledWith(
    "cms_save_note",
    expect.objectContaining({
      p_note: expect.objectContaining({
        content: "<p>Corrected study content.</p>",
      }),
    })
  );
});

it("handles oversized stored content without crashing", async () => {
  mockStoredNote(oversizedNoteHtml);

  openEditor("/admin/notes/edit/protected-note");

  expect(
    await screen.findByRole("alert")
  ).toHaveTextContent(
    "Stored note content could not be loaded safely"
  );

  expect(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  ).toBeDisabled();

  expect(
    screen.getByRole("button", {
      name: "Publish",
    })
  ).toBeDisabled();

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("blocks editing of excessively nested stored content", async () => {
  mockStoredNote(nestedNoteHtml);

  openEditor("/admin/notes/edit/protected-note");

  expect(
    await screen.findByRole("alert")
  ).toHaveTextContent("nested");

  expect(
    screen.getByLabelText("Note title *")
  ).toBeDisabled();

  expect(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  ).toBeDisabled();

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("blocks duplication of invalid stored content", async () => {
  mockStoredNote(oversizedNoteHtml);

  openEditor(
    "/admin/notes/new?duplicate=protected-note"
  );

  expect(
    await screen.findByRole("alert")
  ).toHaveTextContent(
    "Stored note content could not be loaded safely"
  );

  expect(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  ).toBeDisabled();

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("handles oversized preview content safely", async () => {
  openEditor();

  await fillEssentials(oversizedNoteHtml);

  expect(
    screen.queryByRole("alert")
  ).not.toBeInTheDocument();

  fireEvent.click(
    screen.getByRole("button", {
      name: "Preview",
    })
  );

  const dialog = await screen.findByRole("dialog");

  expect(
    within(dialog).getByRole("alert")
  ).toHaveTextContent(
    "Unable to preview rich text content"
  );

  expect(
    within(dialog).getByRole("alert")
  ).toHaveTextContent("too large");

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("handles excessively nested preview content safely", async () => {
  openEditor();

  await fillEssentials(nestedNoteHtml);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Preview",
    })
  );

  const dialog = await screen.findByRole("dialog");

  expect(
    within(dialog).getByRole("alert")
  ).toHaveTextContent("nested");

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("preserves unsaved content after closing a failed preview", async () => {
  openEditor();

  await fillEssentials(oversizedNoteHtml);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Preview",
    })
  );

  const dialog = await screen.findByRole("dialog");

  expect(
    within(dialog).getByRole("alert")
  ).toBeVisible();

  fireEvent.click(
    within(dialog).getByRole("button", {
      name: "Close",
    })
  );

  await waitFor(() =>
    expect(
      screen.queryByRole("dialog")
    ).not.toBeInTheDocument()
  );

  expect(
    screen.getByLabelText(
      "Rich text content",
      { selector: "textarea" }
    )
  ).toHaveValue(oversizedNoteHtml);

  expect(mocks.rpc).not.toHaveBeenCalled();
});

it("preserves Malayalam content during preview and saving", async () => {
  openEditor();

  const content =
    "<p>മലയാളം പഠന കുറിപ്പുകൾ.</p>";

  await fillEssentials(content);

  fireEvent.click(
    screen.getByRole("button", {
      name: "Preview",
    })
  );

  const dialog = await screen.findByRole("dialog");

  expect(
    within(dialog).getByText(
      "മലയാളം പഠന കുറിപ്പുകൾ."
    )
  ).toBeVisible();

  fireEvent.click(
    within(dialog).getByRole("button", {
      name: "Close",
    })
  );

  fireEvent.click(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  );

  await screen.findByRole("heading", {
    name: "Notes table",
  });

  expect(mocks.rpc).toHaveBeenCalledWith(
    "cms_save_note",
    expect.objectContaining({
      p_note: expect.objectContaining({
        content,
      }),
    })
  );
});

it("preserves the 120 KB Notes save limit", async () => {
  openEditor();

  await fillEssentials(
    "<p>" + "a".repeat(120_001) + "</p>"
  );

  fireEvent.click(
    screen.getByRole("button", {
      name: "Save Draft",
    })
  );

  expect(
    await screen.findByRole("alert")
  ).toHaveTextContent("120 KB");

  expect(mocks.rpc).not.toHaveBeenCalled();
});
