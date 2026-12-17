import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import {
  render,
  screen,
  fireEvent,
  waitFor,
  cleanup,
} from "@testing-library/react";

import {
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";

import { MemoryRouter } from "react-router-dom";

const mocks = vi.hoisted(() => ({
  getAllAdminPosts: vi.fn(),
  getPostContentForAdmin: vi.fn(),
  exportAllAdminPosts: vi.fn(),
  publishPost: vi.fn(),
  updateExistingPost: vi.fn(),
  deletePost: vi.fn(),
  success: vi.fn(),
  error: vi.fn(),
  role: "super_admin",
}));

vi.mock("@/lib/cmsAccess", () => ({
  useCmsAccess: () => ({
    id: "test-admin",
    email: "admin@example.test",
    role: mocks.role,
    signOut: async () => {},
  }),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {},
  getImageUrl: (path: string) => path,
}));

vi.mock("@/lib/db", () => ({
  slugify: (text: string) =>
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, ""),
}));

vi.mock("@/lib/config", () => ({
  isOnline: () => true,
}));

vi.mock("@/queries/adminPosts", () => ({
  getAllAdminPosts: mocks.getAllAdminPosts,
  getPostContentForAdmin: mocks.getPostContentForAdmin,
  exportAllAdminPosts: mocks.exportAllAdminPosts,
}));

vi.mock("@/mutations/posts", () => ({
  publishPost: mocks.publishPost,
  updateExistingPost: mocks.updateExistingPost,
  deletePost: mocks.deletePost,
}));

vi.mock("sonner", () => ({
  toast: {
    success: mocks.success,
    error: mocks.error,
  },
}));

vi.mock("react-quill-new", () => ({
  default: ({
    value,
    onChange,
    readOnly,
  }: {
    value: string;
    onChange: (value: string) => void;
    readOnly?: boolean;
  }) => (
    <textarea
      aria-label="Rich text content"
      value={value}
      readOnly={readOnly}
      onChange={(event) =>
        onChange(event.target.value)
      }
    />
  ),
}));

vi.mock("@/components/PageLoader", () => ({
  default: () => <div>Loading...</div>,
}));

vi.mock("@/components/ErrorFallback", () => ({
  default: ({
    message,
    onRetry,
  }: {
    message: string;
    onRetry: () => void;
  }) => (
    <div>
      <p>{message}</p>
      <button onClick={onRetry}>Retry</button>
    </div>
  ),
}));

import AdminArticles from "@/pages/Admin";

const PUBLISHED_DATE =
  "2026-12-01T10:30:45.123Z";

const existing = {
  id: "article-123",
  title: "Python Programming Guide",
  slug: "python-programming-guide",
  category: "Programming",
  status: "published",
  image: "https://example.com/cover.png",
  featured: false,
  views: 100,
  publish_date: PUBLISHED_DATE,
  created_at: PUBLISHED_DATE,
};

const fullContent = {
  content: "<p>Complete Python programming guide.</p>",
  excerpt: "Learn Python programming.",
  author: "Uyarcha Editorial",
  tags: ["Python"],
  seo_title: "Python Guide",
  seo_description: "Learn Python from scratch",
  seo_keywords: "python, programming",
};

const clients: QueryClient[] = [];

beforeEach(() => {
  vi.resetAllMocks();

  mocks.role = "super_admin";

  mocks.getAllAdminPosts.mockResolvedValue([
    existing,
  ]);

  mocks.getPostContentForAdmin.mockResolvedValue(
    fullContent
  );

  mocks.exportAllAdminPosts.mockResolvedValue([
    { ...existing, ...fullContent },
  ]);

  mocks.publishPost.mockResolvedValue({
    success: true,
    message: "Article saved successfully.",
  });

  mocks.updateExistingPost.mockResolvedValue({
    success: true,
    message: "Article updated successfully.",
  });

  mocks.deletePost.mockResolvedValue(undefined);
});

afterEach(() => {
  cleanup();

  for (const client of clients) {
    client.clear();
  }

  clients.length = 0;

  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function openAdmin() {
  const client = new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        gcTime: 0,
      },
      mutations: {
        retry: false,
      },
    },
  });

  clients.push(client);

  const result = render(
    <QueryClientProvider client={client}>
      <MemoryRouter
        initialEntries={["/admin/articles"]}
      >
        <AdminArticles />
      </MemoryRouter>
    </QueryClientProvider>
  );

  await screen.findByRole("button", {
    name: "New article",
  });

  return result;
}

async function openNewArticle() {
  const result = await openAdmin();

  fireEvent.click(
    screen.getByRole("button", {
      name: "New article",
    })
  );

  await screen.findByLabelText(
    "Rich text content"
  );

  return result;
}

async function openExistingArticle() {
  const result = await openAdmin();

  fireEvent.click(
    await screen.findByRole("button", {
      name: `Edit ${existing.title}`,
    })
  );

  await waitFor(() =>
    expect(
      screen.getByPlaceholderText(
        "Title of your story..."
      )
    ).toHaveValue(existing.title)
  );

  await screen.findByLabelText(
    "Rich text content"
  );

  return result;
}

async function fillArticle(
  title = "New Python Article",
  content = "<p>Learn Python with practical examples.</p>"
) {
  fireEvent.change(
    screen.getByPlaceholderText(
      "Title of your story..."
    ),
    {
      target: { value: title },
    }
  );

  fireEvent.change(
    await screen.findByLabelText(
      "Rich text content"
    ),
    {
      target: { value: content },
    }
  );
}

function getStatusField() {
  return screen
    .getByRole("option", {
      name: "Draft Only",
    })
    .closest("select")!;
}

function setStatus(status: string) {
  fireEvent.change(getStatusField(), {
    target: { value: status },
  });
}

describe("Admin article editor", () => {
  it("opens the article management page", async () => {
    await openAdmin();

    expect(
      screen.getByRole("heading", {
        name: "Articles",
      })
    ).toBeVisible();

    expect(
      screen.getByText(existing.title)
    ).toBeVisible();
  });

  it("opens new articles as drafts by default", async () => {
    await openNewArticle();

    expect(getStatusField()).toHaveValue("draft");

    expect(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    ).toBeVisible();
  });

  it("saves a new draft", async () => {
    await openNewArticle();
    await fillArticle();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "New Python Article",
          status: "draft",
          publish_date: null,
        }),
        null
      )
    );
  });

  it("publishes a new article", async () => {
    await openNewArticle();
    await fillArticle();

    setStatus("published");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Publish Story",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "published",
        }),
        null
      )
    );
  });

  it("schedules an article for a future date", async () => {
    const { container } = await openNewArticle();

    await fillArticle();
    setStatus("scheduled");

    const future = new Date(
      Date.now() + 86400000
    );

    const localDate = new Date(
      future.getTime() -
        future.getTimezoneOffset() * 60000
    )
      .toISOString()
      .slice(0, 16);

    const dateField =
      container.querySelector(
        'input[type="datetime-local"]'
      )!;

    fireEvent.change(dateField, {
      target: { value: localDate },
    });

    fireEvent.click(
      screen.getByRole("button", {
        name: "Schedule Story",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "scheduled",
          publish_date: new Date(
            localDate
          ).toISOString(),
        }),
        null
      )
    );
  });

  it("rejects scheduling without a publication date", async () => {
    await openNewArticle();
    await fillArticle();

    setStatus("scheduled");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Schedule Story",
      })
    );

    expect(mocks.error).toHaveBeenCalled();

    expect(
      mocks.publishPost
    ).not.toHaveBeenCalled();
  });

  it("rejects empty rich text", async () => {
    await openNewArticle();

    await fillArticle(
      "Empty Article",
      "<p><br></p>"
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    expect(mocks.error).toHaveBeenCalled();

    expect(
      mocks.publishPost
    ).not.toHaveBeenCalled();
  });

  it("loads complete content when editing", async () => {
    await openExistingArticle();

    expect(
      mocks.getPostContentForAdmin
    ).toHaveBeenCalledWith(existing.id);

    expect(
      screen.getByLabelText("Rich text content")
    ).toHaveValue(fullContent.content);
  });

  it("updates an existing article instead of creating a new one", async () => {
    await openExistingArticle();

    fireEvent.change(
      screen.getByPlaceholderText(
        "Title of your story..."
      ),
      {
        target: {
          value: "Updated Python Guide",
        },
      }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Update Story",
      })
    );

    await waitFor(() =>
      expect(
        mocks.updateExistingPost
      ).toHaveBeenCalledWith(
        existing.id,
        expect.objectContaining({
          title: "Updated Python Guide",
          slug: existing.slug,
        }),
        null
      )
    );

    expect(
      mocks.publishPost
    ).not.toHaveBeenCalled();
  });

  it("preserves the original publication timestamp", async () => {
    await openExistingArticle();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Update Story",
      })
    );

    await waitFor(() =>
      expect(
        mocks.updateExistingPost
      ).toHaveBeenCalledWith(
        existing.id,
        expect.objectContaining({
          publish_date: PUBLISHED_DATE,
        }),
        null
      )
    );
  });

  it("duplicates existing articles as new drafts", async () => {
    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Duplicate ${existing.title}`,
      })
    );

    await waitFor(() =>
      expect(
        screen.getByPlaceholderText(
          "Title of your story..."
        )
      ).toHaveValue(
        `${existing.title} (Copy)`
      )
    );

    expect(getStatusField()).toHaveValue("draft");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          title: `${existing.title} (Copy)`,
          status: "draft",
          publish_date: null,
          featured: false,
        }),
        null
      )
    );

    expect(
      mocks.updateExistingPost
    ).not.toHaveBeenCalled();
  });

  it("prevents duplicate save submissions", async () => {
    mocks.publishPost.mockImplementation(
      () => new Promise(() => {})
    );

    await openNewArticle();
    await fillArticle();

    const button = screen.getByRole("button", {
      name: "Save Draft",
    });

    fireEvent.click(button);
    fireEvent.click(button);

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledTimes(
        1
      )
    );

    expect(
      await screen.findByRole("button", {
        name: "Saving...",
      })
    ).toBeDisabled();
  });

  it("blocks saving when article content cannot load", async () => {
    mocks.getPostContentForAdmin.mockRejectedValueOnce(
      new Error("Content loading failed")
    );

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Edit ${existing.title}`,
      })
    );

    expect(
      await screen.findByRole("alert")
    ).toHaveTextContent("Content loading failed");

    expect(
      screen.getByRole("button", {
        name: "Update Story",
      })
    ).toBeDisabled();
  });

  it("recovers from a content-loading failure", async () => {
    mocks.getPostContentForAdmin.mockRejectedValueOnce(
      new Error("Temporary database error")
    );

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Edit ${existing.title}`,
      })
    );

    await screen.findByRole("alert");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Retry",
      })
    );

    await waitFor(() =>
      expect(
        screen.getByPlaceholderText(
          "Title of your story..."
        )
      ).toHaveValue(existing.title)
    );

    expect(
      screen.getByRole("button", {
        name: "Update Story",
      })
    ).toBeEnabled();
  });

  it("keeps the editor open when saving fails", async () => {
    mocks.publishPost.mockResolvedValueOnce({
      success: false,
      message: "Database unavailable",
    });

    await openNewArticle();
    await fillArticle();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalled()
    );

    expect(
      screen.getByPlaceholderText(
        "Title of your story..."
      )
    ).toHaveValue("New Python Article");

    expect(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    ).toBeEnabled();
  });

  it("removes the existing cover image", async () => {
    await openExistingArticle();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Remove cover image",
      })
    );

    expect(
      screen.getByText("No image")
    ).toBeVisible();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Update Story",
      })
    );

    await waitFor(() =>
      expect(
        mocks.updateExistingPost
      ).toHaveBeenCalledWith(
        existing.id,
        expect.objectContaining({
          image: "",
        }),
        null
      )
    );
  });

  it("hides deletion controls from editors", async () => {
    mocks.role = "editor";

    await openAdmin();

    expect(
      screen.queryByRole("button", {
        name: `Delete ${existing.title}`,
      })
    ).not.toBeInTheDocument();
  });

  it("allows super-admin deletion after confirmation", async () => {
    vi.spyOn(window, "confirm")
      .mockReturnValue(true);

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Delete ${existing.title}`,
      })
    );

    await waitFor(() =>
      expect(mocks.deletePost).toHaveBeenCalledWith(
        existing.id
      )
    );
  });

  it("does not delete when confirmation is cancelled", async () => {
    vi.spyOn(window, "confirm")
      .mockReturnValue(false);

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Delete ${existing.title}`,
      })
    );

    expect(
      mocks.deletePost
    ).not.toHaveBeenCalled();
  });

  it("requests complete records for JSON export", async () => {
    const createObjectURL = vi.fn(
      () => "blob:test-export"
    );

    const revokeObjectURL = vi.fn();

    vi.stubGlobal(
      "URL",
      class extends URL {
        static createObjectURL = createObjectURL;
        static revokeObjectURL = revokeObjectURL;
      }
    );

    const click = vi
      .spyOn(
        HTMLAnchorElement.prototype,
        "click"
      )
      .mockImplementation(() => {});

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Export JSON",
      })
    );

    await waitFor(() =>
      expect(click).toHaveBeenCalledTimes(1)
    );

    expect(
      mocks.exportAllAdminPosts
    ).toHaveBeenCalledTimes(1);

    expect(createObjectURL).toHaveBeenCalledWith(
      expect.any(Blob)
    );

    expect(mocks.success).toHaveBeenCalledWith(
      "Exported 1 articles."
    );
  });
});
describe("Admin article resource-limit protection", () => {
  const oversizedContent =
    "<p>" + "a".repeat(500_001) + "</p>";

  const deeplyNestedContent =
    "<div>".repeat(110) +
    "Nested article content" +
    "</div>".repeat(110);

  function expectNoWrite() {
    expect(
      mocks.publishPost
    ).not.toHaveBeenCalled();

    expect(
      mocks.updateExistingPost
    ).not.toHaveBeenCalled();
  }

  async function expectValidationError() {
    await waitFor(() =>
      expect(mocks.error).toHaveBeenCalled()
    );

    expectNoWrite();
  }

  it("rejects oversized draft content", async () => {
    await openNewArticle();

    await fillArticle(
      "Oversized Article",
      oversizedContent
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await expectValidationError();
  });

  it("rejects excessively nested draft content", async () => {
    await openNewArticle();

    await fillArticle(
      "Deeply Nested Article",
      deeplyNestedContent
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await expectValidationError();
  });

  it("prevents publishing oversized content", async () => {
    await openNewArticle();

    await fillArticle(
      "Oversized Published Article",
      oversizedContent
    );

    setStatus("published");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Publish Story",
      })
    );

    await expectValidationError();
  });

  it("preserves unsaved content after validation failure", async () => {
    await openNewArticle();

    await fillArticle(
      "Preserve Unsaved Article",
      oversizedContent
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await expectValidationError();

    expect(
      screen.getByPlaceholderText(
        "Title of your story..."
      )
    ).toHaveValue("Preserve Unsaved Article");

    expect(
      screen.getByLabelText("Rich text content")
    ).toHaveValue(oversizedContent);

    expect(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    ).toBeEnabled();
  });

  it("allows saving after oversized content is corrected", async () => {
    await openNewArticle();

    await fillArticle(
      "Corrected Article",
      oversizedContent
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await expectValidationError();

    const correctedContent =
      "<p>Corrected article with valid content.</p>";

    fireEvent.change(
      screen.getByLabelText("Rich text content"),
      {
        target: {
          value: correctedContent,
        },
      }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Corrected Article",
          content: correctedContent,
          status: "draft",
        }),
        null
      )
    );

    expect(
      mocks.publishPost
    ).toHaveBeenCalledTimes(1);
  });

  it("prevents updating an article with oversized content", async () => {
    await openExistingArticle();

    fireEvent.change(
      screen.getByLabelText("Rich text content"),
      {
        target: {
          value: oversizedContent,
        },
      }
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Update Story",
      })
    );

    await expectValidationError();

    expect(
      screen.getByLabelText("Rich text content")
    ).toHaveValue(oversizedContent);
  });

  it("blocks editing oversized stored article content", async () => {
    mocks.getPostContentForAdmin.mockResolvedValueOnce({
      ...fullContent,
      content: oversizedContent,
    });

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Edit ${existing.title}`,
      })
    );

    expect(
      await screen.findByRole("alert")
    ).toBeVisible();

    expect(
      screen.getByRole("button", {
        name: "Update Story",
      })
    ).toBeDisabled();

    expectNoWrite();
  });

  it("blocks editing excessively nested stored content", async () => {
    mocks.getPostContentForAdmin.mockResolvedValueOnce({
      ...fullContent,
      content: deeplyNestedContent,
    });

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Edit ${existing.title}`,
      })
    );

    expect(
      await screen.findByRole("alert")
    ).toBeVisible();

    expect(
      screen.getByRole("button", {
        name: "Update Story",
      })
    ).toBeDisabled();

    expectNoWrite();
  });

  it("blocks duplication of oversized stored content", async () => {
    mocks.getPostContentForAdmin.mockResolvedValueOnce({
      ...fullContent,
      content: oversizedContent,
    });

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Duplicate ${existing.title}`,
      })
    );

    expect(
      await screen.findByRole("alert")
    ).toBeVisible();

    expect(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    ).toBeDisabled();

    expectNoWrite();
  });

  it("recovers after invalid stored content is corrected", async () => {
    mocks.getPostContentForAdmin.mockResolvedValueOnce({
      ...fullContent,
      content: oversizedContent,
    });

    await openAdmin();

    fireEvent.click(
      screen.getByRole("button", {
        name: `Edit ${existing.title}`,
      })
    );

    await screen.findByRole("alert");

    fireEvent.click(
      screen.getByRole("button", {
        name: "Retry",
      })
    );

    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: "Update Story",
        })
      ).toBeEnabled()
    );

    expect(
      await screen.findByLabelText("Rich text content")
    ).toHaveValue(fullContent.content);

    expectNoWrite();
  });

  it("preserves valid Malayalam article content", async () => {
    await openNewArticle();

    const content =
      "<p>മലയാളം ഉള്ളടക്ക പരിശോധന.</p>";

    await fillArticle(
      "Malayalam Article",
      content
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Malayalam Article",
          content,
          status: "draft",
        }),
        null
      )
    );
  });

  it("removes executable markup before saving", async () => {
    await openNewArticle();

    await fillArticle(
      "Sanitized Article",
      '<p onclick="alert(1)">Safe article content.</p>' +
      "<script>alert(1)</script>"
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Save Draft",
      })
    );

    await waitFor(() =>
      expect(mocks.publishPost).toHaveBeenCalledWith(
        expect.objectContaining({
          content: "<p>Safe article content.</p>",
        }),
        null
      )
    );
  });
});