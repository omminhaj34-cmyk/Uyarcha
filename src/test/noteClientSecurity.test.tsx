import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";

import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

import {
  MemoryRouter,
  Routes,
  Route,
} from "react-router-dom";

import { HelmetProvider } from "react-helmet-async";
import type { ReactNode } from "react";

import NoteResource from "@/pages/NoteResource";

import {
  defaultStudySettings,
  type StudyResource,
} from "@/lib/study";

const mocks = vi.hoisted(() => ({
  getStudyResource: vi.fn(),
  getRelatedStudyResources: vi.fn(),
  getStudySettings: vi.fn(),
  trackPortalEvent: vi.fn(),
  trackAnalyticsEvent: vi.fn(),
}));

vi.mock("@/lib/studyApi", () => ({
  getStudyResource: mocks.getStudyResource,
  getRelatedStudyResources: mocks.getRelatedStudyResources,
  getStudySettings: mocks.getStudySettings,
  studySettingsKey: ["study-settings"],
}));

vi.mock("@/lib/portalAnalytics", () => ({
  trackPortalEvent: mocks.trackPortalEvent,
}));

vi.mock("@/lib/analytics", () => ({
  trackAnalyticsEvent: mocks.trackAnalyticsEvent,
}));

vi.mock("@/components/Layout", () => ({
  default: ({ children }: { children: ReactNode }) => (
    <main>{children}</main>
  ),
}));

vi.mock("@/pages/NotFound", () => ({
  default: () => <h1>Resource not found</h1>,
}));

const note: StudyResource = {
  id: "protected-note",
  slug: "protected-note",
  title: "Protected Study Resource",
  description: "Study resource description",

  category_name: "Notes",
  category_kind: "notes",

  subject_id: "subject-1",
  subject_code: "AIT401",
  subject_name: "Deep Learning",
  subject_slug: "deep-learning",

  university_name: "KTU",
  university_slug: "ktu",

  scheme_name: "2019 Scheme",
  scheme_slug: "2019",

  course_name: "B.Tech",
  course_slug: "btech",

  branch_name: "Artificial Intelligence",
  branch_slug: "artificial-intelligence",

  semester_number: 7,
  module_number: 1,
  module_name: "Introduction",

  exam_session: null,
  academic_year: "2026",

  external_url:
    "https://drive.google.com/file/d/TestResource123/view",

  is_featured: false,
  view_count: 0,

  content: "<p>Valid study material</p>",
  tags: [],
  author: "Uyarcha",

  seo_title: null,
  seo_description: null,
  og_image: null,
  canonical_url: null,
  allow_index: true,

  published_at: "2026-12-17T00:00:00Z",
  updated_at: "2026-12-17T00:00:00Z",
};

const oversized =
  "<p>" + "a".repeat(500001) + "</p>";

const nested =
  "<div>".repeat(110) +
  "Nested study material" +
  "</div>".repeat(110);

const clients: QueryClient[] = [];

function renderNote(content: string) {
  mocks.getStudyResource.mockResolvedValue({
    ...note,
    content,
  });

  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
        refetchOnWindowFocus: false,
      },
    },
  });

  clients.push(client);

  return render(
    <HelmetProvider>
      <QueryClientProvider client={client}>
        <MemoryRouter
          initialEntries={[
            "/notes/resource/protected-note/",
          ]}
        >
          <Routes>
            <Route
              path="/notes/resource/:slug/"
              element={<NoteResource />}
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </HelmetProvider>,
  );
}

async function expectUnavailable() {
  const alert = await screen.findByRole("alert");

  expect(alert).toBeVisible();

  expect(alert).toHaveTextContent(
    "Study resource temporarily unavailable",
  );

  expect(
    document.querySelector("article"),
  ).toBeNull();

  expect(
    screen.queryByRole("link", {
      name: /external download/i,
    }),
  ).not.toBeInTheDocument();
}

describe("Notes client resource protection", () => {
  beforeEach(() => {
    vi.resetAllMocks();

    localStorage.clear();
    sessionStorage.clear();

    mocks.getStudySettings.mockResolvedValue(
      defaultStudySettings,
    );

    mocks.getRelatedStudyResources.mockResolvedValue([]);
  });

  afterEach(() => {
    cleanup();

    clients.forEach((client) => client.clear());
    clients.length = 0;

    localStorage.clear();
    sessionStorage.clear();
  });

  it("rejects oversized Notes content", async () => {
    renderNote(oversized);

    await expectUnavailable();
  });

  it("rejects excessively nested Notes content", async () => {
    renderNote(nested);

    await expectUnavailable();
  });

  it("prevents indexing when Notes content is rejected", async () => {
    renderNote(oversized);

    await expectUnavailable();

    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="robots"]'),
      ).toHaveAttribute("content", "noindex, follow");
    });
  });

  it("retries the Notes request when requested", async () => {
    renderNote(oversized);

    await expectUnavailable();

    fireEvent.click(
      screen.getByRole("button", {
        name: /try again/i,
      }),
    );

    await waitFor(() => {
      expect(
        mocks.getStudyResource,
      ).toHaveBeenCalledTimes(2);
    });
  });

  it("does not track rejected Notes content", async () => {
    renderNote(oversized);

    await expectUnavailable();

    expect(
      mocks.trackPortalEvent,
    ).not.toHaveBeenCalled();

    expect(
      mocks.trackAnalyticsEvent,
    ).not.toHaveBeenCalled();
  });

  it("does not request related resources for rejected content", async () => {
    renderNote(nested);

    await expectUnavailable();

    expect(
      mocks.getRelatedStudyResources,
    ).not.toHaveBeenCalled();
  });

  it("preserves valid Malayalam Notes content", async () => {
    const text = "മലയാളം പഠന കുറിപ്പുകൾ";

    renderNote(`<p>${text}</p>`);

    expect(
      await screen.findByText(text),
    ).toBeVisible();

    expect(
      document.querySelector("article"),
    ).toHaveTextContent(text);

    const link = screen.getByRole("link", {
      name: /external download/i,
    });

    expect(link).toHaveAttribute(
      "href",
      note.external_url,
    );

    expect(link).toHaveAttribute(
      "target",
      "_blank",
    );

    expect(link).toHaveAttribute(
      "rel",
      "nofollow noopener noreferrer",
    );

    await waitFor(() => {
      expect(
        mocks.trackPortalEvent,
      ).toHaveBeenCalledWith(
        "note_view",
        { resource_type: "notes" },
        note.id,
      );

      expect(
        mocks.getRelatedStudyResources,
      ).toHaveBeenCalledWith(
        note.subject_id,
        note.id,
        expect.any(AbortSignal),
      );
    });
  });

  it("recovers after retrying rejected Notes content", async () => {
    renderNote(oversized);

    await expectUnavailable();

    mocks.getStudyResource.mockResolvedValue({
      ...note,
      content: "<p>Recovered study material</p>",
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: /try again/i,
      }),
    );

    expect(
      await screen.findByText(
        "Recovered study material",
      ),
    ).toBeVisible();

    expect(
      screen.queryByRole("alert"),
    ).not.toBeInTheDocument();

    await waitFor(() => {
      expect(
        document.head.querySelector('meta[name="robots"]'),
      ).toBeNull();

      expect(
        mocks.trackPortalEvent,
      ).toHaveBeenCalledTimes(1);

      expect(
        mocks.getRelatedStudyResources,
      ).toHaveBeenCalledTimes(1);
    });
  });
});