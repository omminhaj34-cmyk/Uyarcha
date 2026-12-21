import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import JobCard from "@/components/JobCard";
import JobFormModal from "@/components/JobFormModal";
import { EXTERNAL_APPLY_REL } from "@/lib/jobPages";
import { defaultStudySettings } from "@/lib/study";
import type { Job } from "@/types/job";

const mocks = vi.hoisted(() => ({
  getPublishedJobs: vi.fn(),
  getStudySettings: vi.fn(),
}));

vi.mock("@/queries/jobs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/queries/jobs")>();
  return {
    ...actual,
    getPublishedJobs: mocks.getPublishedJobs,
  };
});

vi.mock("@/lib/studyApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/studyApi")>();
  return {
    ...actual,
    getStudySettings: mocks.getStudySettings,
  };
});

import Jobs from "@/pages/Jobs";

function makeJob(overrides: Partial<Job> = {}): Job {
  return {
    id: "ff730043-6cd8-4e43-aa8d-afddf6ecfd93",
    title: "Backend Engineer",
    company_name: "Uyarcha Partner Co",
    role: "Backend Developer",
    description: "Build reliable APIs.",
    work_arrangement: "Remote",
    employment_type: "Full-time",
    location: "India",
    application_url: "https://company.example.com/apply",
    application_deadline: "2099-12-31",
    status: "published",
    created_at: "2026-12-01T00:00:00Z",
    ...overrides,
  };
}

describe("Jobs validation, rel attributes, configurable labels, and admin modal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getStudySettings.mockResolvedValue({ ...defaultStudySettings });
  });

  it("renders external apply links with nofollow noopener noreferrer sponsored and target=_blank, and email as mailto:", () => {
    const { rerender } = render(
      <MemoryRouter>
        <JobCard job={makeJob({ application_url: "https://careers.example.com/role" })} />
      </MemoryRouter>,
    );

    const externalLink = screen.getByRole("link", { name: /Apply Now/i });
    expect(externalLink).toHaveAttribute("href", "https://careers.example.com/role");
    expect(externalLink).toHaveAttribute("target", "_blank");
    expect(externalLink).toHaveAttribute("rel", EXTERNAL_APPLY_REL);

    rerender(
      <MemoryRouter>
        <JobCard job={makeJob({ application_url: "jobs@example.com" })} />
      </MemoryRouter>,
    );

    const mailLink = screen.getByRole("link", { name: /Apply Now/i });
    expect(mailLink).toHaveAttribute("href", "mailto:jobs@example.com");
    expect(mailLink).toHaveAttribute("rel", EXTERNAL_APPLY_REL);
    expect(mailLink).not.toHaveAttribute("target", "_blank");
  });

  it("hides expired listings on Jobs page and uses the configurable jobs_label instead of verified", async () => {
    mocks.getPublishedJobs.mockResolvedValue([
      makeJob({ id: "11111111-1111-4111-8111-111111111111", title: "Active Engineer", application_deadline: "2099-12-31" }),
      makeJob({ id: "22222222-2222-4222-8222-222222222222", title: "Expired Engineer", application_deadline: "2020-01-01" }),
    ]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/jobs/"]}>
            <Jobs />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Active Engineer")).toBeInTheDocument();
    });

    expect(screen.queryByText("Expired Engineer")).not.toBeInTheDocument();
    expect(screen.getByText(/Discover curated tech positions/i)).toBeInTheDocument();
    expect(screen.queryByText(/Discover verified tech positions/i)).not.toBeInTheDocument();
  });

  it("warns on URL shorteners, rejects malformed https://user@host URLs, and normalizes emails + deadline in JobFormModal", () => {
    const onSave = vi.fn();

    render(
      <JobFormModal
        isOpen
        onClose={vi.fn()}
        job={null}
        onSave={onSave}
        isSaving={false}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText(/Full Stack Software Engineer/i), {
      target: { value: "Systems Engineer" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Uyarcha Technologies/i), {
      target: { value: "Acme Systems" },
    });
    fireEvent.change(screen.getByPlaceholderText(/Describe the core/i), {
      target: { value: "Design distributed storage services." },
    });

    const urlInput = screen.getByLabelText(/Application URL or Email/i);

    fireEvent.change(urlInput, { target: { value: "https://bit.ly/3xYz" } });
    expect(screen.getByRole("status")).toHaveTextContent(/URL shortener/i);

    fireEvent.change(urlInput, { target: { value: "https://career@domain.com" } });
    fireEvent.click(screen.getByRole("button", { name: /Publish Job/i }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Malformed application URL/i)).toBeInTheDocument();

    fireEvent.change(urlInput, { target: { value: "career@domain.com" } });
    fireEvent.change(screen.getByLabelText(/Application Deadline/i), {
      target: { value: "2027-06-30" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Publish Job/i }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave.mock.calls[0][0]).toMatchObject({
      application_url: "mailto:career@domain.com",
      application_deadline: "2027-06-30",
    });
  });
});
