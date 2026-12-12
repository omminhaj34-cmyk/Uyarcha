import { createContext, useContext } from "react";

export const cmsRoleNames = {
  super_admin: "Super Admin",
  editor: "Editor",
  contributor: "Contributor",
} as const;
export type CmsRole = keyof typeof cmsRoleNames;

export interface CmsAccess {
  id: string;
  email: string;
  role: CmsRole;
  signOut: () => Promise<void>;
}

export const CmsAccessContext = createContext<CmsAccess | null>(null);

export function useCmsAccess() {
  const access = useContext(CmsAccessContext);
  if (!access) throw new Error("A CMS session is required.");
  return access;
}

export function resolveCmsRole(profile: { role: string; cms_role: string | null } | null): CmsRole | null {
  if (profile?.cms_role != null) {
    return Object.prototype.hasOwnProperty.call(cmsRoleNames, profile.cms_role) ? profile.cms_role as CmsRole : null;
  }
  return profile?.role === "admin" ? "super_admin" : null;
}
