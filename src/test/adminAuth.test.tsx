import { act, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import ProtectedRoute from "@/components/ProtectedRoute";
import { resolveCmsRole, useCmsAccess } from "@/lib/cmsAccess";

const auth = vi.hoisted(() => ({
  notify: undefined as undefined | ((event: string, session: { user: { id: string; email: string } }) => void),
  profile: vi.fn(),
  query: vi.fn(),
  assurance: vi.fn(),
  signOut: vi.fn(),
  session: { user: { id: "profile-test-id", email: "profile-admin@example.test" } },
}));

vi.mock("@/lib/supabase", () => ({
  supabase: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: auth.profile }) }) }),
    rpc: auth.query,
    auth: {
      onAuthStateChange: (callback: typeof auth.notify) => {
        auth.notify = callback;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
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
        <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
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
