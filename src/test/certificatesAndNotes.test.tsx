import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { dedupeCertificates, findDuplicateCertificate } from "@/lib/certificates";
import { saveCertificate } from "@/mutations/certificateService";
import { defaultStudySettings } from "@/lib/study";
import type { Certificate } from "@/types/certificate";

const mocks = vi.hoisted(() => ({
  getCertificates: vi.fn(),
  useStudySettings: vi.fn(),
}));

vi.mock("@/queries/getCertificates", () => ({
  getCertificates: mocks.getCertificates,
}));

vi.mock("@/lib/studyApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/studyApi")>();
  return {
    ...actual,
    useStudySettings: mocks.useStudySettings,
  };
});

import Certificates from "@/pages/Certificates";

function makeCert(id: string, overrides: Partial<Certificate> = {}): Certificate {
  return {
    id,
    title: "AWS Solutions Architect",
    issuer: "Amazon Web Services",
    description: "Cloud architecture credential.",
    image: "",
    verify_url: "https://aws.amazon.com/verify",
    issue_date: "2026-01-15",
    created_at: "2026-01-15T00:00:00Z",
    pricing_type: "free",
    price: null,
    currency: "INR",
    ...overrides,
  };
}

describe("Certificates deduplication, configurable badge, and noindex visibility toggle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useStudySettings.mockReturnValue({ data: { ...defaultStudySettings } });
  });

  it("detects and deduplicates certificates with matching normalized title + issuer", () => {
    const first = makeCert("1", { title: "TypeScript Fundamentals", issuer: "Uyarcha" });
    const duplicate = makeCert("2", { title: "  typescript   fundamentals ", issuer: "uyarcha" });
    const distinct = makeCert("3", { title: "React Testing", issuer: "Uyarcha" });

    expect(findDuplicateCertificate({ title: "TypeScript Fundamentals", issuer: "uyarcha" }, [first])).toEqual(first);
    expect(findDuplicateCertificate({ id: "1", title: "TypeScript Fundamentals", issuer: "Uyarcha" }, [first])).toBeUndefined();
    expect(dedupeCertificates([first, duplicate, distinct]).map((c) => c.id)).toEqual(["1", "3"]);
  });

  it("rejects duplicate title + issuer in saveCertificate when existing certificates are provided", async () => {
    const result = await saveCertificate(
      { title: "Cloud Foundations", issuer: "Google Cloud", pricing_type: "free" },
      null,
      [{ id: "existing-1", title: "cloud foundations", issuer: "GOOGLE CLOUD" }],
    );

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/already exists/i);
  });

  it("renders Featured Credentials default badge and deduplicates duplicate certificates on the page", async () => {
    mocks.getCertificates.mockResolvedValue([
      makeCert("1", { title: "Cloud Architect", issuer: "GCP" }),
      makeCert("2", { title: "cloud   architect", issuer: "gcp" }),
      makeCert("3", { title: "Security Essentials", issuer: "ISC2" }),
    ]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/certificates/"]}>
            <Certificates />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText("Cloud Architect")).toBeInTheDocument();
      expect(screen.getByText("Security Essentials")).toBeInTheDocument();
    });

    expect(screen.getByText("Featured Credentials")).toBeInTheDocument();
    expect(screen.queryByText("Verified Credentials")).not.toBeInTheDocument();
    expect(screen.getAllByRole("heading", { name: "Cloud Architect" })).toHaveLength(1);
    const robots = document.head.querySelector('meta[name="robots"]');
    expect(robots?.getAttribute("content") ?? "").not.toContain("noindex");
    expect(document.head.querySelector('link[rel="canonical"]')?.getAttribute("href")).toBe(
      "https://uyarcha.tech/certificates/",
    );
  });

  it("hides certificate cards and emits noindex when certificates_visible is false", async () => {
    mocks.useStudySettings.mockReturnValue({
      data: {
        ...defaultStudySettings,
        certificates_visible: false,
      },
    });
    mocks.getCertificates.mockResolvedValue([makeCert("1", { title: "Hidden Cert" })]);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <HelmetProvider>
        <QueryClientProvider client={queryClient}>
          <MemoryRouter initialEntries={["/certificates/"]}>
            <Certificates />
          </MemoryRouter>
        </QueryClientProvider>
      </HelmetProvider>,
    );

    await waitFor(() => {
      expect(screen.getByRole("heading", { name: /currently unavailable/i })).toBeInTheDocument();
      const robots = document.head.querySelector('meta[name="robots"]');
      expect(robots?.getAttribute("content")).toContain("noindex");
    });

    expect(screen.queryByText("Hidden Cert")).not.toBeInTheDocument();
  });
});
