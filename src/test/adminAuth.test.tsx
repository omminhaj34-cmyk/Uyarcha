import type { ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import ProtectedRoute from "@/components/ProtectedRoute";
import { resolveCmsRole, useCmsAccess } from "@/lib/cmsAccess";
import { externalReportingKey, internalReportingKey } from "@/lib/cmsReporting";

const auth = vi.hoisted(() => ({
  notify: undefined as undefined | ((event: string, session: { user: { id: string; email: string }; expires_at: number } | null) => void),
  profile: vi.fn(),
  query: vi.fn(),
  assurance: vi.fn(),
  signOut: vi.fn(),
  unsubscribe: vi.fn(),
  session: {
    user: {
      id: "profile-test-id",
      email: "profile-admin@example.test",
    },
    expires_at: Math.floor(Date.now() / 1000) + 3600,
  },
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: auth.profile }) }) }),
    rpc: auth.query,
    auth: {
      onAuthStateChange: (callback: typeof auth.notify) => {
        auth.notify = callback;
        return { data: { subscription: { unsubscribe: auth.unsubscribe } } };
      },
      getSession: async () => ({ data: { session: auth.session } }),
      mfa: {
        getAuthenticatorAssuranceLevel: auth.assurance,
        listFactors: async () => ({ data: { all: [{ id: "test-factor", factor_type: "totp", status: "verified" }] } }),
      },
      signOut: auth.signOut,
    },
  },
}));

function CmsContent() {
  return <p>CMS access granted to {useCmsAccess().role}</p>;
}

function signIn() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <HelmetProvider>
        <MemoryRouter>
          <ProtectedRoute><CmsContent /></ProtectedRoute>
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>,
  );
  act(() => auth.notify?.("SIGNED_IN", auth.session));
}

describe("CMS profile authentication", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    auth.profile.mockResolvedValue({ data: { role: "admin", cms_role: null }, error: null });
    auth.assurance.mockResolvedValue({ data: { currentLevel: "aal2" }, error: null });
    auth.query.mockResolvedValue({ data: "super_admin", error: null });
    auth.signOut.mockResolvedValue({ error: null });
  });

  it("reports a missing column and keeps the CMS closed", async () => {
    auth.profile.mockResolvedValue({ data: null, error: { code: "42703", message: "column profiles.cms_role does not exist" } });
    signIn();
    expect(await screen.findByText(/CMS authorization migration needs to be applied/)).toBeVisible();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(auth.query).not.toHaveBeenCalled();
  });

  it("requires MFA even when the profile is a legacy administrator", async () => {
    auth.assurance.mockResolvedValue({ data: { currentLevel: "aal1" }, error: null });
    signIn();
    expect(await screen.findByRole("textbox", { name: "Authenticator code" })).toBeVisible();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(auth.query).not.toHaveBeenCalled();
  });

  it("admits an existing administrator only after the server confirms the MFA role", async () => {
    signIn();
    expect(await screen.findByText("CMS access granted to super_admin")).toBeVisible();
    expect(auth.query).toHaveBeenCalledWith("cms_role");
  });

  it("rejects the legacy default editor when the account has no explicit CMS role", async () => {
    auth.profile.mockResolvedValue({ data: { role: "editor", cms_role: null }, error: null });
    signIn();
    expect(await screen.findByText(/Your account needs a CMS role/)).toBeVisible();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(auth.signOut).toHaveBeenCalledOnce();
  });

  it("rejects an MFA session when the database role does not match", async () => {
    auth.query.mockResolvedValue({ data: null, error: null });
    signIn();
    expect(await screen.findByText(/Supabase could not verify this CMS role/)).toBeVisible();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
  });

  it("recognizes each valid role and rejects unknown explicit roles", () => {
    for (const role of ["super_admin", "editor", "contributor"]) {
      expect(resolveCmsRole({ role: "editor", cms_role: role })).toBe(role);
    }
    expect(resolveCmsRole({ role: "admin", cms_role: "unknown" })).toBeNull();
  });
});


describe("CMS session expiration", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    auth.session.expires_at =
      Math.floor(Date.now() / 1000) + 3600;

    auth.profile.mockResolvedValue({
      data: { role: "admin", cms_role: null },
      error: null,
    });

    auth.assurance.mockResolvedValue({
      data: { currentLevel: "aal2" },
      error: null,
    });

    auth.query.mockResolvedValue({
      data: "super_admin",
      error: null,
    });

    auth.signOut.mockResolvedValue({
      error: null,
    });
  });

  it("admits a valid unexpired session", async () => {
    signIn();

    expect(
      await screen.findByText(/CMS access granted/)
    ).toBeVisible();

    expect(auth.query).toHaveBeenCalledWith("cms_role");
  });

  it("rejects an already expired session", async () => {
    auth.session.expires_at =
      Math.floor(Date.now() / 1000) - 60;

    signIn();

    expect(
      await screen.findByText(/session is invalid or has expired/i)
    ).toBeVisible();

    expect(
      screen.queryByText(/CMS access granted/)
    ).not.toBeInTheDocument();

    expect(auth.query).not.toHaveBeenCalled();
  });

  it("rejects a missing expiration timestamp", async () => {
    auth.session.expires_at =
      undefined as unknown as number;

    signIn();

    expect(
      await screen.findByText(/session is invalid or has expired/i)
    ).toBeVisible();

    expect(
      screen.queryByText(/CMS access granted/)
    ).not.toBeInTheDocument();

    expect(auth.query).not.toHaveBeenCalled();
  });

  it("rejects a NaN expiration timestamp", async () => {
    auth.session.expires_at = Number.NaN;

    signIn();

    expect(
      await screen.findByText(/session is invalid or has expired/i)
    ).toBeVisible();

    expect(
      screen.queryByText(/CMS access granted/)
    ).not.toBeInTheDocument();
  });

  it("rejects an infinite expiration timestamp", async () => {
    auth.session.expires_at = Number.POSITIVE_INFINITY;

    signIn();

    expect(
      await screen.findByText(/session is invalid or has expired/i)
    ).toBeVisible();

    expect(
      screen.queryByText(/CMS access granted/)
    ).not.toBeInTheDocument();
  });

  it("rejects a negative expiration timestamp", async () => {
    auth.session.expires_at = -1;

    signIn();

    expect(
      await screen.findByText(/session is invalid or has expired/i)
    ).toBeVisible();

    expect(
      screen.queryByText(/CMS access granted/)
    ).not.toBeInTheDocument();
  });
});

describe("CMS session lifecycle", () => {
  const SESSION_LIFETIME_SECONDS = 600;
  const SESSION_LIFETIME_MS = SESSION_LIFETIME_SECONDS * 1000;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-17T12:00:00.000Z"));

    auth.session.expires_at =
      Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;

    auth.profile.mockResolvedValue({
      data: { role: "admin", cms_role: null },
      error: null,
    });

    auth.assurance.mockResolvedValue({
      data: { currentLevel: "aal2" },
      error: null,
    });

    auth.query.mockResolvedValue({
      data: "super_admin",
      error: null,
    });

    auth.signOut.mockResolvedValue({
      error: null,
    });
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  function createSession(
    expiresAtSeconds: number,
    user = auth.session.user,
  ) {
    return {
      user: { ...user },
      expires_at: expiresAtSeconds,
    };
  }

  function createDeferred<T>() {
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((res) => {
      resolve = res;
    });
    return { promise, resolve };
  }

  function createTestQueryClient() {
    return new QueryClient({
      defaultOptions: {
        queries: {
          gcTime: Infinity,
          retry: false,
        },
      },
    });
  }

  function renderProtected(
    queryClient = createTestQueryClient(),
    children: ReactNode = <CmsContent />,
  ) {
    return render(
      <QueryClientProvider client={queryClient}>
        <HelmetProvider>
          <MemoryRouter>
            <ProtectedRoute>{children}</ProtectedRoute>
          </MemoryRouter>
        </HelmetProvider>
      </QueryClientProvider>,
    );
  }

  async function notifyAndVerify(
    event: "SIGNED_IN" | "TOKEN_REFRESHED" | "USER_UPDATED",
    session: ReturnType<typeof createSession>,
    expectedRole = "super_admin",
  ) {
    let resolveQueryDone!: () => void;
    const queryDone = new Promise<void>((resolve) => {
      resolveQueryDone = resolve;
    });

    auth.query.mockImplementationOnce(() => {
      const p = Promise.resolve({ data: expectedRole, error: null });
      void p.then(() => queueMicrotask(resolveQueryDone));
      return p;
    });

    await act(async () => {
      auth.notify?.(event, session);
      await vi.advanceTimersByTimeAsync(0);
      await queryDone;
    });
  }

  it("automatically expires an authenticated session at its deadline", async () => {
    const expiry = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
    renderProtected();

    await notifyAndVerify("SIGNED_IN", createSession(expiry));

    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_LIFETIME_MS);
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByText(/Your session has expired\. Please sign in again\./i)).toBeVisible();
    expect(screen.getByRole("heading", { name: "Admin Portal" })).toBeVisible();
  });

  it("extends the expiration timer on TOKEN_REFRESHED and expires at the updated deadline", async () => {
    const startSeconds = Math.floor(Date.now() / 1000);
    const initialExpiry = startSeconds + SESSION_LIFETIME_SECONDS;
    const refreshedExpiry = startSeconds + SESSION_LIFETIME_SECONDS * 2;

    renderProtected();

    await notifyAndVerify("SIGNED_IN", createSession(initialExpiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(300_000);
    });

    await notifyAndVerify("TOKEN_REFRESHED", createSession(refreshedExpiry));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(350_000);
    });

    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();
    expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(550_000);
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByText(/Your session has expired\. Please sign in again\./i)).toBeVisible();
  });

  it("clears cached CMS query data when a session expires", async () => {
    const queryClient = createTestQueryClient();
    const extKey = externalReportingKey(auth.session.user.id, "super_admin");
    const intKey = internalReportingKey(auth.session.user.id, "super_admin");

    queryClient.setQueryData(extKey, {
      analytics: { state: "integration_required" },
      ads: { state: "integration_required" },
    });
    queryClient.setQueryData(intKey, {
      notes: [{ title: "Test Note", count: 3 }],
      subjects: [],
      jobs: [],
      certificates: [],
      timeline: [],
    });

    const expiry = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
    renderProtected(queryClient);

    await notifyAndVerify("SIGNED_IN", createSession(expiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_LIFETIME_MS - 1_000);
    });

    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();
    expect(queryClient.getQueryData(extKey)).toBeDefined();
    expect(queryClient.getQueryData(intKey)).toBeDefined();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_000);
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByText(/Your session has expired\. Please sign in again\./i)).toBeVisible();
    expect(queryClient.getQueryData(extKey)).toBeUndefined();
    expect(queryClient.getQueryData(intKey)).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it("ignores stale authentication verification results after the session expires", async () => {
    const roleRpc = createDeferred<{ data: string | null; error: null }>();
    let notifyRpcCalled!: () => void;
    const rpcCalled = new Promise<void>((resolve) => {
      notifyRpcCalled = resolve;
    });

    auth.query.mockImplementationOnce(() => {
      notifyRpcCalled();
      return roleRpc.promise;
    });

    const expiry = Math.floor(Date.now() / 1000) + 60;
    renderProtected();

    await act(async () => {
      auth.notify?.("SIGNED_IN", createSession(expiry));
      await vi.advanceTimersByTimeAsync(0);
      await rpcCalled;
    });

    expect(auth.query).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });

    expect(screen.getByText(/Your session has expired\. Please sign in again\./i)).toBeVisible();

    await act(async () => {
      roleRpc.resolve({ data: "super_admin", error: null });
      await roleRpc.promise;
      await new Promise<void>((resolve) => queueMicrotask(resolve));
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByText(/Your session has expired\. Please sign in again\./i)).toBeVisible();
  });

  it("cleans up subscriptions, timers, and pending async work on unmount", async () => {
    const roleRpc = createDeferred<{ data: string | null; error: null }>();
    let notifyRpcCalled!: () => void;
    const rpcCalled = new Promise<void>((resolve) => {
      notifyRpcCalled = resolve;
    });

    auth.query.mockImplementationOnce(() => {
      notifyRpcCalled();
      return roleRpc.promise;
    });

    const consoleErrorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const setTimeoutSpy = vi.spyOn(window, "setTimeout");
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");

    try {
      const expiry = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
      const view = renderProtected();

      await act(async () => {
        auth.notify?.("SIGNED_IN", createSession(expiry));
        await vi.advanceTimersByTimeAsync(0);
        await rpcCalled;
      });

      const expiryCallIndex = setTimeoutSpy.mock.calls.findIndex(
        ([callback, delay]) =>
          typeof callback === "function" && delay === SESSION_LIFETIME_MS,
      );
      expect(expiryCallIndex).toBeGreaterThanOrEqual(0);
      const expiryTimerId = setTimeoutSpy.mock.results[expiryCallIndex]?.value;
      expect(expiryTimerId).toBeDefined();

      view.unmount();

      expect(auth.unsubscribe).toHaveBeenCalledOnce();
      expect(clearTimeoutSpy).toHaveBeenCalledWith(expiryTimerId);

      await act(async () => {
        roleRpc.resolve({ data: "super_admin", error: null });
        await roleRpc.promise;
        await new Promise<void>((resolve) => queueMicrotask(resolve));
        await vi.advanceTimersByTimeAsync(SESSION_LIFETIME_MS);
      });

      expect(consoleErrorSpy).not.toHaveBeenCalled();
      expect(view.container).toBeEmptyDOMElement();
    } finally {
      consoleErrorSpy.mockRestore();
      clearTimeoutSpy.mockRestore();
      setTimeoutSpy.mockRestore();
    }
  });

  it("cancels the session expiration timer on logout", async () => {
    function CmsContentWithSignOut() {
      const access = useCmsAccess();
      return (
        <div>
          <p>CMS access granted to {access.role}</p>
          <button type="button" onClick={() => void access.signOut()}>
            Sign out
          </button>
        </div>
      );
    }

    const setTimeoutSpy = vi.spyOn(window, "setTimeout");
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");

    try {
      const expiry = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
      renderProtected(createTestQueryClient(), <CmsContentWithSignOut />);

      await notifyAndVerify("SIGNED_IN", createSession(expiry));

      const expiryCallIndex = setTimeoutSpy.mock.calls.findIndex(
        ([callback, delay]) =>
          typeof callback === "function" && delay === SESSION_LIFETIME_MS,
      );
      expect(expiryCallIndex).toBeGreaterThanOrEqual(0);
      const expiryTimerId = setTimeoutSpy.mock.results[expiryCallIndex]?.value;
      expect(expiryTimerId).toBeDefined();

      expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

      let resolveSignOutDone!: () => void;
      const signOutDone = new Promise<void>((resolve) => {
        resolveSignOutDone = resolve;
      });
      auth.signOut.mockImplementationOnce(() => {
        const p = Promise.resolve({ error: null });
        void p.then(() => queueMicrotask(resolveSignOutDone));
        return p;
      });

      await act(async () => {
        fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
        await signOutDone;
      });

      expect(auth.signOut).toHaveBeenCalledOnce();
      expect(clearTimeoutSpy).toHaveBeenCalledWith(expiryTimerId);
      expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Admin Portal" })).toBeVisible();

      await act(async () => {
        await vi.advanceTimersByTimeAsync(SESSION_LIFETIME_MS + 100_000);
      });

      expect(screen.queryByText(/session has expired/i)).not.toBeInTheDocument();
      expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Admin Portal" })).toBeVisible();
    } finally {
      clearTimeoutSpy.mockRestore();
      setTimeoutSpy.mockRestore();
    }
  });

  it("signs out an authenticated user after 30 minutes of inactivity", async () => {
    const queryClient = createTestQueryClient();
    const extKey = externalReportingKey(auth.session.user.id, "super_admin");
    queryClient.setQueryData(extKey, {
      analytics: { state: "integration_required" },
      ads: { state: "integration_required" },
    });

    const longExpiry = Math.floor(Date.now() / 1000) + 3600;
    renderProtected(queryClient);

    await notifyAndVerify("SIGNED_IN", createSession(longExpiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    let resolveSignOutDone!: () => void;
    const signOutDone = new Promise<void>((resolve) => {
      resolveSignOutDone = resolve;
    });
    auth.signOut.mockImplementationOnce(() => {
      const p = Promise.resolve({ error: null });
      void p.then(() => queueMicrotask(resolveSignOutDone));
      return p;
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(30 * 60 * 1000);
    });

    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();
    expect(auth.signOut).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(15_000);
      await signOutDone;
    });

    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Admin Portal" })).toBeVisible();
    expect(queryClient.getQueryData(extKey)).toBeUndefined();
  });

  it("resets the 30-minute inactivity timer when user activity occurs", async () => {
    const longExpiry = Math.floor(Date.now() / 1000) + 3600;
    renderProtected();

    await notifyAndVerify("SIGNED_IN", createSession(longExpiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(25 * 60 * 1000);
    });

    act(() => {
      window.dispatchEvent(new Event("keydown"));
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
    });

    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();
    expect(auth.signOut).not.toHaveBeenCalled();

    let resolveSignOutDone!: () => void;
    const signOutDone = new Promise<void>((resolve) => {
      resolveSignOutDone = resolve;
    });
    auth.signOut.mockImplementationOnce(() => {
      const p = Promise.resolve({ error: null });
      void p.then(() => queueMicrotask(resolveSignOutDone));
      return p;
    });

    await act(async () => {
      await vi.advanceTimersByTimeAsync(20 * 60 * 1000 + 15_000);
      await signOutDone;
    });

    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Admin Portal" })).toBeVisible();
  });

  it("clears cached CMS query data when a non-SIGNED_OUT event reports a missing session", async () => {
    const queryClient = createTestQueryClient();
    const extKey = externalReportingKey(auth.session.user.id, "super_admin");
    const intKey = internalReportingKey(auth.session.user.id, "super_admin");

    queryClient.setQueryData(extKey, {
      analytics: { state: "integration_required" },
      ads: { state: "integration_required" },
    });
    queryClient.setQueryData(intKey, {
      notes: [{ title: "Test Note", count: 3 }],
      subjects: [],
      jobs: [],
      certificates: [],
      timeline: [],
    });

    const expiry = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
    renderProtected(queryClient);

    await notifyAndVerify("SIGNED_IN", createSession(expiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    act(() => {
      auth.notify?.("USER_UPDATED", null);
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Admin Portal" })).toBeVisible();
    expect(queryClient.getQueryData(extKey)).toBeUndefined();
    expect(queryClient.getQueryData(intKey)).toBeUndefined();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });

  it("immediately suspends CMS access and clears cache when switching to a different account", async () => {
    const queryClient = createTestQueryClient();
    const extKey = externalReportingKey(auth.session.user.id, "super_admin");
    const intKey = internalReportingKey(auth.session.user.id, "super_admin");

    queryClient.setQueryData(extKey, {
      analytics: { state: "integration_required" },
      ads: { state: "integration_required" },
    });
    queryClient.setQueryData(intKey, {
      notes: [{ title: "User A Note", count: 5 }],
      subjects: [],
      jobs: [],
      certificates: [],
      timeline: [],
    });

    const expiry = Math.floor(Date.now() / 1000) + SESSION_LIFETIME_SECONDS;
    renderProtected(queryClient);

    await notifyAndVerify("SIGNED_IN", createSession(expiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    const roleRpc = createDeferred<{ data: string | null; error: null }>();
    let notifyRpcCalled!: () => void;
    const rpcCalled = new Promise<void>((resolve) => {
      notifyRpcCalled = resolve;
    });

    auth.profile.mockResolvedValueOnce({
      data: { role: "editor", cms_role: "editor" },
      error: null,
    });
    auth.query.mockImplementationOnce(() => {
      notifyRpcCalled();
      return roleRpc.promise;
    });

    const secondUserSession = createSession(expiry, {
      id: "second-admin-id",
      email: "editor@example.test",
    });

    act(() => {
      auth.notify?.("SIGNED_IN", secondUserSession);
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByText(/Verifying security credentials/i)).toBeVisible();
    expect(queryClient.getQueryData(extKey)).toBeUndefined();
    expect(queryClient.getQueryData(intKey)).toBeUndefined();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(0);
      await rpcCalled;
    });

    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();

    await act(async () => {
      roleRpc.resolve({ data: "editor", error: null });
      await roleRpc.promise;
      await new Promise<void>((resolve) => queueMicrotask(resolve));
    });

    expect(screen.getByText("CMS access granted to editor")).toBeVisible();
  });

  it("updates role on TOKEN_REFRESHED downgrade and closes CMS when role is revoked", async () => {
    const startSeconds = Math.floor(Date.now() / 1000);
    const initialExpiry = startSeconds + SESSION_LIFETIME_SECONDS;
    const refreshedExpiry = startSeconds + SESSION_LIFETIME_SECONDS * 2;

    renderProtected();

    await notifyAndVerify("SIGNED_IN", createSession(initialExpiry));
    expect(screen.getByText("CMS access granted to super_admin")).toBeVisible();

    auth.profile.mockResolvedValueOnce({
      data: { role: "editor", cms_role: "editor" },
      error: null,
    });

    await notifyAndVerify("TOKEN_REFRESHED", createSession(refreshedExpiry), "editor");
    expect(screen.getByText("CMS access granted to editor")).toBeVisible();

    let resolveSignOutDone!: () => void;
    const signOutDone = new Promise<void>((resolve) => {
      resolveSignOutDone = resolve;
    });
    auth.profile.mockResolvedValueOnce({
      data: { role: "editor", cms_role: null },
      error: null,
    });
    auth.signOut.mockImplementationOnce(() => {
      const p = Promise.resolve({ error: null });
      void p.then(() => queueMicrotask(resolveSignOutDone));
      return p;
    });

    await act(async () => {
      auth.notify?.("TOKEN_REFRESHED", createSession(refreshedExpiry + 60));
      await vi.advanceTimersByTimeAsync(0);
      await signOutDone;
    });

    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(screen.queryByText(/CMS access granted/)).not.toBeInTheDocument();
    expect(screen.getByText(/Your account needs a CMS role/i)).toBeVisible();
  });
});
