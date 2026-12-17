import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CmsAccessContext, type CmsAccess } from "@/lib/cmsAccess";
import {
  externalReportingKey,
  getExternalReporting,
  internalReportingKey,
  type CmsAnalytics,
  type ExternalReporting,
} from "@/lib/cmsReporting";
import Reporting from "@/pages/cms/Reporting";

const supabaseMocks = vi.hoisted(() => ({
  rpc: vi.fn(),
  invoke: vi.fn(),
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    rpc: supabaseMocks.rpc,
    functions: {
      invoke: supabaseMocks.invoke,
    },
  },
}));

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeAccess(overrides: Partial<CmsAccess> = {}): CmsAccess {
  return {
    id: "super-admin-1",
    email: "admin1@example.test",
    role: "super_admin",
    signOut: vi.fn().mockResolvedValue(undefined),
    ...overrides,
  };
}

function makeAnalytics(noteTitle: string): CmsAnalytics {
  return {
    notes: [{ id: "note-1", title: noteTitle, count: 42 }],
    subjects: [{ id: "sub-1", title: "Algorithms (CS301)", count: 18 }],
    jobs: [{ id: "job-1", title: "Backend Engineer", count: 9 }],
    certificates: [{ id: "cert-1", title: "Cloud Foundations", count: 11 }],
    timeline: [{ date: "2026-12-17", views: 50, downloads: 12, applies: 3, certificates: 2 }],
  };
}

function makeExternal(impressions: number, revenue: number): ExternalReporting {
  return {
    analytics: {
      state: "ready",
      users: 150,
      activeUsers: 45,
      views: 890,
      daily: [],
      sources: [{ title: "Organic Search", count: 110 }],
      pages: [{ title: "/notes", count: 400 }],
    },
    ads: {
      state: "ready",
      impressions,
      revenue,
      currency: "USD",
    },
  };
}

function renderReporting(
  report: "traffic" | "popular" | "downloads" | "applies" | "ads",
  access: CmsAccess,
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } }),
) {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <CmsAccessContext.Provider value={access}>
          <Reporting report={report} />
        </CmsAccessContext.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("CMS analytics and reporting security", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("scopes internal and external reporting query keys by both user ID and role", () => {
    expect(externalReportingKey("user-1", "super_admin")).not.toEqual(
      externalReportingKey("user-2", "super_admin"),
    );
    expect(externalReportingKey("user-1", "super_admin")).not.toEqual(
      externalReportingKey("user-1", "editor"),
    );
    expect(internalReportingKey("user-1", "super_admin")).not.toEqual(
      internalReportingKey("user-2", "super_admin"),
    );
    expect(internalReportingKey("user-1", "super_admin")).not.toEqual(
      internalReportingKey("user-1", "contributor"),
    );
  });

  it("isolates internal reporting cache per Super Admin user ID on a shared QueryClient", async () => {
    const sharedClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    supabaseMocks.rpc
      .mockResolvedValueOnce({ data: makeAnalytics("User 1 Popular Note"), error: null })
      .mockResolvedValueOnce({ data: makeAnalytics("User 2 Popular Note"), error: null });

    renderReporting("popular", makeAccess({ id: "super-admin-1" }), sharedClient);
    expect(await screen.findByText("User 1 Popular Note")).toBeVisible();

    renderReporting("popular", makeAccess({ id: "super-admin-2" }), sharedClient);
    expect(await screen.findByText("User 2 Popular Note")).toBeVisible();

    expect(supabaseMocks.rpc).toHaveBeenCalledTimes(2);
    expect(supabaseMocks.rpc).toHaveBeenNthCalledWith(1, "cms_analytics");
    expect(supabaseMocks.rpc).toHaveBeenNthCalledWith(2, "cms_analytics");
    expect(
      sharedClient.getQueryData(internalReportingKey("super-admin-1", "super_admin")),
    ).toBeDefined();
    expect(
      sharedClient.getQueryData(internalReportingKey("super-admin-2", "super_admin")),
    ).toBeDefined();
  });

  it("isolates external AdSense reporting cache per Super Admin user ID on a shared QueryClient", async () => {
    const sharedClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    supabaseMocks.invoke
      .mockResolvedValueOnce({ data: makeExternal(1200, 120.5), error: null })
      .mockResolvedValueOnce({ data: makeExternal(4500, 450.25), error: null });

    renderReporting("ads", makeAccess({ id: "super-admin-1" }), sharedClient);
    expect(await screen.findByText((1200).toLocaleString())).toBeVisible();
    expect(screen.getByText(/120\.50/)).toBeVisible();

    renderReporting("ads", makeAccess({ id: "super-admin-2" }), sharedClient);
    expect(await screen.findByText((4500).toLocaleString())).toBeVisible();
    expect(screen.getByText(/450\.25/)).toBeVisible();

    expect(supabaseMocks.invoke).toHaveBeenCalledTimes(2);
    expect(supabaseMocks.invoke).toHaveBeenCalledWith("cms-analytics", { method: "GET" });
    expect(
      sharedClient.getQueryData(externalReportingKey("super-admin-1", "super_admin")),
    ).toBeDefined();
    expect(
      sharedClient.getQueryData(externalReportingKey("super-admin-2", "super_admin")),
    ).toBeDefined();
  });

  it("does not invoke external Google analytics when viewing internal reports", async () => {
    supabaseMocks.rpc.mockResolvedValue({
      data: makeAnalytics("Internal Only Note"),
      error: null,
    });

    renderReporting("popular", makeAccess());
    expect(await screen.findByText("Internal Only Note")).toBeVisible();

    expect(supabaseMocks.rpc).toHaveBeenCalledWith("cms_analytics");
    expect(supabaseMocks.invoke).not.toHaveBeenCalled();

    supabaseMocks.invoke.mockResolvedValueOnce({
      data: makeExternal(500, 25),
      error: null,
    });

    renderReporting("traffic", makeAccess({ id: "super-admin-traffic" }));
    expect(await screen.findByText((890).toLocaleString())).toBeVisible();
    expect(supabaseMocks.invoke).toHaveBeenCalledTimes(1);
    expect(supabaseMocks.rpc).toHaveBeenCalledTimes(1);
  });

  it("blocks Editor and Contributor accounts from viewing or fetching analytics", () => {
    for (const role of ["editor", "contributor"] as const) {
      for (const report of ["traffic", "popular", "ads"] as const) {
        const view = renderReporting(report, makeAccess({ id: `${role}-user`, role }));
        expect(screen.getByText("Super Admin access required")).toBeVisible();
        view.unmount();
      }
    }

    expect(supabaseMocks.rpc).not.toHaveBeenCalled();
    expect(supabaseMocks.invoke).not.toHaveBeenCalled();
  });

  it("renders loading and error states and retries internal analytics on demand", async () => {
    const firstAttempt = createDeferred<{ data: CmsAnalytics | null; error: { message: string } | null }>();
    supabaseMocks.rpc
      .mockImplementationOnce(() => firstAttempt.promise)
      .mockResolvedValueOnce({ data: makeAnalytics("Recovered Note"), error: null });

    renderReporting("popular", makeAccess());

    expect(screen.getByLabelText("Loading")).toHaveAttribute("aria-busy", "true");

    await act(async () => {
      firstAttempt.resolve({ data: null, error: { message: "Analytics RPC failed" } });
      await firstAttempt.promise;
    });

    expect(await screen.findByRole("alert")).toHaveTextContent("Analytics RPC failed");

    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByText("Recovered Note")).toBeVisible();
    expect(supabaseMocks.rpc).toHaveBeenCalledTimes(2);
  });

  it("treats HTTP 404 from cms-analytics Edge Function as integration_required", async () => {
    supabaseMocks.invoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: "Edge Function returned a non-2xx status code",
        context: new Response(null, { status: 404 }),
      },
    });

    const result = await getExternalReporting();
    expect(result).toEqual({
      analytics: { state: "integration_required" },
      ads: { state: "integration_required" },
    });

    supabaseMocks.invoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: "Edge Function returned a non-2xx status code",
        context: new Response(null, { status: 404 }),
      },
    });

    renderReporting("ads", makeAccess());
    expect(await screen.findByText("Integration required")).toBeVisible();
  });

  it("surfaces non-404 Edge Function failures and garbage-collects reporting cache on unmount (gcTime: 0)", async () => {
    supabaseMocks.invoke.mockResolvedValueOnce({
      data: null,
      error: {
        message: "Forbidden",
        context: new Response(null, { status: 403 }),
      },
    });

    await expect(getExternalReporting()).rejects.toThrow("Forbidden");

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    supabaseMocks.invoke.mockResolvedValueOnce({
      data: makeExternal(900, 42.1),
      error: null,
    });

    const view = renderReporting("ads", makeAccess(), queryClient);

    expect(await screen.findByText((900).toLocaleString())).toBeVisible();
    expect(
      queryClient.getQueryData(externalReportingKey("super-admin-1", "super_admin")),
    ).toBeDefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(2);

    view.unmount();

    await waitFor(() => {
      expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
    });
    expect(
      queryClient.getQueryData(externalReportingKey("super-admin-1", "super_admin")),
    ).toBeUndefined();
  });
});
