import { DEFAULT_SITE_TAGLINE } from "./siteConfig";

export const SITE_URL = "https://uyarcha.tech";

// The longer edition includes the entire article at the original URL.
export const preferredArticleSlugs: Readonly<Record<string, string | undefined>> = {
  "ai-vs-human-jobs-what-will-actually-change-by-2030": "ai-vs-human-jobs-what-will-actually-change-by-2030-1",
};

export const publicPages = {
  "/": {
    title: "Uyarcha | Technology, AI and Software Engineering",
    description: DEFAULT_SITE_TAGLINE,
  },
  "/blog/": {
    title: "Technology and Engineering Blog | Uyarcha",
    description: "Browse Uyarcha's coverage of technology, AI, programming, and web development.",
  },
  "/about/": {
    title: "About Uyarcha",
    description: "Learn about Uyarcha's mission, editorial approach, and the people behind the technology publication.",
  },
  "/contact/": {
    title: "Contact Uyarcha",
    description: "Contact Uyarcha with editorial feedback, collaboration ideas, and questions about the site.",
  },
  "/privacy-policy/": {
    title: "Privacy Policy | Uyarcha",
    description: "Read how Uyarcha handles personal information, cookies, third-party services, and privacy choices.",
  },
  "/terms/": {
    title: "Terms and Conditions | Uyarcha",
    description: "Read the terms for using Uyarcha's articles, study resources, and career listings.",
  },
  "/disclaimer/": {
    title: "Disclaimer | Uyarcha",
    description: "Learn how to confirm the details of career listings and third-party resources featured on Uyarcha.",
  },
  "/editorial-policy/": {
    title: "Editorial and Job Verification Policy | Uyarcha",
    description: "Learn how Uyarcha sources and reviews job listings, and how to report a correction.",
  },
  "/career-resources/": {
    title: "Career Resources and Internship Preparation | Uyarcha",
    description: "Practice writing an internship resume, explaining engineering decisions, and building an AI portfolio.",
  },
  "/certificates/": {
    title: "Certificates and Achievements | Uyarcha",
    description: "Explore verifiable certificates, achievements, and professional technical credentials on Uyarcha.",
  },
  "/jobs/": {
    title: "Technology Jobs and Careers | Uyarcha",
    description: "Browse technology roles and filter openings by work arrangement and employment type.",
  },
  "/notes/": {
    title: "Study Resources and KTU Notes | Uyarcha",
    description: "Browse notes, previous question papers, textbooks, and syllabus resources by university, branch, semester, and subject.",
  },
  "/internship/": {
    title: "Internships and Career Training | Uyarcha",
    description: "Learn about hands-on technical internships, mentoring, and career training at Uyarcha.",
  },
};

export function directoryPath(pathname: string) {
  return pathname.replace(/\/+$/, "") + "/";
}

export function articlePath(slug: string) {
  return `/article/${encodeURIComponent(slug)}/`;
}

export function authorPath(slug: string) {
  return `/author/${encodeURIComponent(slug)}/`;
}

const innerRouteLabels: Readonly<Record<string, string>> = {
  "/blog/": "Blog",
  "/jobs/": "Jobs",
  "/internship/": "Internship",
  "/notes/": "Study Resources",
  "/certificates/": "Certificates",
  "/about/": "About",
  "/contact/": "Contact",
  "/privacy-policy/": "Privacy Policy",
  "/terms/": "Terms and Conditions",
  "/disclaimer/": "Disclaimer",
  "/editorial-policy/": "Editorial Policy",
  "/career-resources/": "Career Resources",
  "/search/": "Search",
};

export function buildDefaultBreadcrumbs(path?: string, pageTitle?: string) {
  if (!path || path === "/") return undefined;
  const normalized = directoryPath(path);
  if (normalized === "/") return undefined;
  if (normalized in innerRouteLabels) {
    return [
      { label: "Home", path: "/" },
      { label: innerRouteLabels[normalized], path: normalized },
    ];
  }
  const cleanTitle = (pageTitle ?? "").replace(/\s*\|\s*Uyarcha\s*$/i, "").trim();
  if (normalized.startsWith("/article/")) {
    return [
      { label: "Home", path: "/" },
      { label: "Blog", path: "/blog/" },
      { label: cleanTitle || "Article", path: normalized },
    ];
  }
  if (normalized.startsWith("/author/")) {
    return [
      { label: "Home", path: "/" },
      { label: "Blog", path: "/blog/" },
      { label: cleanTitle || "Author", path: normalized },
    ];
  }
  if (normalized.startsWith("/jobs/")) {
    return [
      { label: "Home", path: "/" },
      { label: "Jobs", path: "/jobs/" },
      { label: cleanTitle || "Job Opening", path: normalized },
    ];
  }
  return [
    { label: "Home", path: "/" },
    { label: cleanTitle || normalized, path: normalized },
  ];
}

export function pageAllowsAdSense(pathname: string) {
  return !/^\/(?:admin|jobs|internships?|notes\/resource|search|contact|privacy-policy|terms|disclaimer|editorial-policy|404(?:\.html)?)(?:\/|$)/i.test(pathname);
}

export function serializeJson(value: unknown) {
  return JSON.stringify(value).replace(/</g, "\\u003c");
}
