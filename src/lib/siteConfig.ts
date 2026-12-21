/**
 * Central site configuration and safety defaults.
 * Keep relative imports only so Node/tsx build scripts can import this module directly.
 */

export const ADS_ENABLED = false;

export const DEFAULT_SITE_TAGLINE =
  "Technology, AI and Software Engineering — practical articles, curated jobs, and study resources on Uyarcha.";

export const DEFAULT_JOBS_LABEL = "curated";
export const DEFAULT_CERTIFICATES_LABEL = "Featured Credentials";
export const DEFAULT_CERTIFICATES_VISIBLE = true;
export const DEFAULT_ARTICLE_AUTHOR = "Uyarcha Team";
export const DEFAULT_ARTICLE_AUTHOR_BIO =
  "Engineers and educators publishing practical technology guides, career insights, and structured study resources for students and developers.";

export interface SiteNavItem {
  label: string;
  to: string;
  end?: boolean;
}

export const MAIN_NAV_ITEMS: readonly SiteNavItem[] = [
  { label: "Home", to: "/", end: true },
  { label: "Blog", to: "/blog/" },
  { label: "Jobs", to: "/jobs/" },
  { label: "Notes", to: "/notes/" },
  { label: "Certificates", to: "/certificates/" },
  { label: "About", to: "/about/" },
  { label: "Contact", to: "/contact/" },
  { label: "Privacy Policy", to: "/privacy-policy/" },
];

export const FOOTER_QUICK_LINKS: readonly SiteNavItem[] = [
  { label: "Home", to: "/" },
  { label: "Blog", to: "/blog/" },
  { label: "Jobs", to: "/jobs/" },
  { label: "Internship", to: "/internship/" },
  { label: "Notes", to: "/notes/" },
  { label: "Certificates", to: "/certificates/" },
  { label: "About", to: "/about/" },
  { label: "Contact", to: "/contact/" },
  { label: "Privacy Policy", to: "/privacy-policy/" },
  { label: "Career Resources", to: "/career-resources/" },
  { label: "Editorial Policy", to: "/editorial-policy/" },
  { label: "Terms and Conditions", to: "/terms/" },
  { label: "Disclaimer", to: "/disclaimer/" },
];

export interface SocialLinkItem {
  id: "facebook" | "x" | "instagram" | "youtube";
  label: string;
  href: string;
}

export const SOCIAL_LINKS: readonly SocialLinkItem[] = [
  {
    id: "facebook",
    label: "Facebook",
    href: "https://www.facebook.com/profile.php?id=61575456004486",
  },
  {
    id: "x",
    label: "X (Twitter)",
    href: "https://x.com/uyarcha82791",
  },
  {
    id: "instagram",
    label: "Instagram",
    href: "https://www.instagram.com/uyarchatech?igsh=MWZhdWxrYTNiaGZiaA==",
  },
  {
    id: "youtube",
    label: "Youtube",
    href: "https://www.youtube.com/@uyarchatech",
  },
];

export interface AuthorProfile {
  id?: string;
  slug: string;
  name: string;
  role?: string | null;
  bio: string;
  avatar_url?: string | null;
  website_url?: string | null;
}

export function areAdSlotsEnabled(dbAdsEnabled?: boolean | null): boolean {
  return ADS_ENABLED && Boolean(dbAdsEnabled);
}

export function authorSlug(name?: string | null): string {
  const normalized = (name ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return normalized || "uyarcha-team";
}
