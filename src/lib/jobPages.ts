import type { Job } from "../types/job";

export const jobIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const publicJobColumns = "id,title,company_name,role,description,work_arrangement,employment_type,location,application_url,status,created_at,published_at,updated_at";
export const automationJobColumns = "source_url,application_deadline,last_verified_at,jobposting_details";
export const EXTERNAL_APPLY_REL = "nofollow noopener noreferrer sponsored";

const EMAIL_PATTERN = /^[^\s@:]+@[^\s@]+\.[^\s@]+$/;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const CF_EMAIL_PROTECTION_PATTERN = /\/cdn-cgi\/l\/email-protection/i;
const URL_SHORTENER_HOSTS = new Set([
  "bit.ly",
  "tinyurl.com",
  "t.co",
  "goo.gl",
  "ow.ly",
  "is.gd",
  "buff.ly",
  "rb.gy",
  "tiny.cc",
  "shorturl.at",
  "cutt.ly",
  "rebrand.ly",
  "lnkd.in",
]);

export function jobPath(id: string) {
  return `/jobs/${id.toLowerCase()}/`;
}

export function indiaDate(now = new Date()) {
  return new Date(now.getTime() + (5.5 * 60 * 60 * 1000)).toISOString().slice(0, 10);
}

export function isValidIsoDate(value?: string | null): value is string {
  if (!value || !ISO_DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const parsed = new Date(Date.UTC(year, month - 1, day));
  return (
    parsed.getUTCFullYear() === year &&
    parsed.getUTCMonth() === month - 1 &&
    parsed.getUTCDate() === day
  );
}

export function isExpiredJob(job: Pick<Job, "application_deadline">, now = new Date()): boolean {
  return Boolean(
    job.application_deadline &&
      isValidIsoDate(job.application_deadline) &&
      job.application_deadline < indiaDate(now),
  );
}

export function isCurrentJob(job: Job, now = new Date()) {
  const published = !job.published_at || Date.parse(job.published_at) <= now.getTime();
  const current =
    !job.application_deadline ||
    (isValidIsoDate(job.application_deadline) && job.application_deadline >= indiaDate(now));
  const verified = !job.source_url || (job.last_verified_at && Date.parse(job.last_verified_at) >= now.getTime() - 7 * 86400_000);
  return job.status === "published" && published && current && Boolean(verified);
}

export function decodeCloudflareEmailProtection(value: string): string | null {
  const hashMatch = value.match(/\/cdn-cgi\/l\/email-protection#([0-9a-f]+)/i);
  if (!hashMatch) return null;
  const hex = hashMatch[1];
  if (hex.length < 4 || hex.length % 2 !== 0) return null;
  const key = parseInt(hex.slice(0, 2), 16);
  if (Number.isNaN(key)) return null;
  let decoded = "";
  for (let i = 2; i < hex.length; i += 2) {
    const byte = parseInt(hex.slice(i, i + 2), 16);
    if (Number.isNaN(byte)) return null;
    decoded += String.fromCharCode(byte ^ key);
  }
  const email = decoded.trim();
  return EMAIL_PATTERN.test(email) ? `mailto:${email}` : null;
}

export function isShortenedUrl(value?: string | null): boolean {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    return URL_SHORTENER_HOSTS.has(host);
  } catch {
    return false;
  }
}

export function applicationLink(value?: string | null, httpsOnly = false) {
  const raw = (value ?? "").trim();
  if (!raw) return null;

  if (!httpsOnly) {
    if (/^mailto:/i.test(raw)) {
      const rest = raw.slice(7).trim();
      const address = rest.split("?")[0].trim();
      return EMAIL_PATTERN.test(address) ? `mailto:${rest}` : null;
    }
    if (EMAIL_PATTERN.test(raw)) {
      return `mailto:${raw}`;
    }
  }

  if (CF_EMAIL_PROTECTION_PATTERN.test(raw)) {
    return httpsOnly ? null : decodeCloudflareEmailProtection(raw);
  }

  try {
    const url = new URL(raw);
    const schemes = httpsOnly ? ["https:"] : ["https:", "http:"];
    if (!schemes.includes(url.protocol) || url.username || url.password) {
      return null;
    }
    if (CF_EMAIL_PROTECTION_PATTERN.test(url.pathname)) {
      return httpsOnly ? null : decodeCloudflareEmailProtection(url.href);
    }
    return url.href;
  } catch {
    return null;
  }
}

export interface ApplicationValidationResult {
  ok: boolean;
  normalized: string | null;
  error?: string;
  isShortener: boolean;
}

export function validateApplicationInput(value?: string | null): ApplicationValidationResult {
  const raw = (value ?? "").trim();
  if (!raw) {
    return { ok: true, normalized: null, isShortener: false };
  }

  if (/^mailto:/i.test(raw)) {
    const rest = raw.slice(7).trim();
    const address = rest.split("?")[0].trim();
    if (!EMAIL_PATTERN.test(address)) {
      return {
        ok: false,
        normalized: null,
        error: "Enter a valid email address after mailto: (e.g. mailto:careers@company.com).",
        isShortener: false,
      };
    }
    return { ok: true, normalized: `mailto:${rest}`, isShortener: false };
  }

  if (EMAIL_PATTERN.test(raw)) {
    return { ok: true, normalized: `mailto:${raw}`, isShortener: false };
  }

  if (CF_EMAIL_PROTECTION_PATTERN.test(raw)) {
    const decoded = decodeCloudflareEmailProtection(raw);
    if (decoded) {
      return { ok: true, normalized: decoded, isShortener: false };
    }
    return {
      ok: false,
      normalized: null,
      error: "Cloudflare email-protection URLs cannot be saved as apply links. Enter an email address directly instead.",
      isShortener: false,
    };
  }

  const hasScheme = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(raw);
  if (!hasScheme && raw.includes("@")) {
    return {
      ok: false,
      normalized: null,
      error: "Enter a valid email address (e.g. careers@company.com) or a full https:// application URL.",
      isShortener: false,
    };
  }

  const candidate = hasScheme ? raw : `https://${raw}`;
  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" && url.protocol !== "http:") {
      return {
        ok: false,
        normalized: null,
        error: "Application link must use https://, http://, or a valid email address.",
        isShortener: false,
      };
    }
    if (url.username || url.password) {
      return {
        ok: false,
        normalized: null,
        error: "Malformed application URL: remove embedded '@' credentials or enter a direct email address.",
        isShortener: false,
      };
    }
    if (CF_EMAIL_PROTECTION_PATTERN.test(url.pathname)) {
      return {
        ok: false,
        normalized: null,
        error: "Cloudflare email-protection URLs cannot be saved as apply links.",
        isShortener: false,
      };
    }
    if (!url.hostname.includes(".")) {
      return {
        ok: false,
        normalized: null,
        error: "Enter a valid website domain or email address for the application link.",
        isShortener: false,
      };
    }
    return {
      ok: true,
      normalized: url.href,
      isShortener: isShortenedUrl(url.href),
    };
  } catch {
    return {
      ok: false,
      normalized: null,
      error: "Enter a valid application URL (https://...) or email address.",
      isShortener: false,
    };
  }
}

export function jobMeta(job: Job) {
  return {
    title: `${job.title} at ${job.company_name} | Uyarcha`,
    description: `${job.title} at ${job.company_name}. ${[job.location, job.employment_type, job.work_arrangement].filter(Boolean).join(" · ")}. View role details and application information.`.slice(0, 160),
    path: jobPath(job.id),
  };
}

export function verifiedPostingDetails(job: Job) {
  const details = job.jobposting_details;
  if (!details || typeof details !== "object" || Array.isArray(details) || details.country !== "IN"
      || typeof details.date_posted !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(details.date_posted)) return undefined;
  return { country: details.country, date_posted: details.date_posted, city: typeof details.city === "string" ? details.city : null };
}

export function jobPosting(job: Job, descriptionHtml: string, now = new Date()) {
  const details = verifiedPostingDetails(job);
  const validDeadline =
    typeof job.application_deadline === "string" &&
    isValidIsoDate(job.application_deadline) &&
    job.application_deadline >= indiaDate(now);
  if (!validDeadline || !isCurrentJob(job, now) || !details || details.date_posted > indiaDate(now)
      || !applicationLink(job.source_url, true) || !applicationLink(job.application_url, true)
      || job.application_url !== job.source_url || !job.title.trim() || !job.company_name.trim() || !descriptionHtml.trim()) return undefined;
  const employmentTypes: Record<Job["employment_type"], string> = {
    "Full-time": "FULL_TIME", "Part-time": "PART_TIME", "Internship": "INTERN", "Contract": "CONTRACTOR",
  };
  const geography = job.work_arrangement === "Remote" ? {
    jobLocationType: "TELECOMMUTE",
    applicantLocationRequirements: { "@type": "Country", name: "India" },
  } : details.city ? {
    jobLocation: { "@type": "Place", address: {
      "@type": "PostalAddress", addressLocality: details.city, addressCountry: details.country,
    } },
  } : null;
  if (!geography) return undefined;
  return {
    "@context": "https://schema.org",
    "@type": "JobPosting",
    title: job.title,
    description: descriptionHtml,
    hiringOrganization: { "@type": "Organization", name: job.company_name },
    datePosted: details.date_posted,
    employmentType: employmentTypes[job.employment_type],
    identifier: { "@type": "PropertyValue", name: job.company_name, value: job.id },
    validThrough: `${job.application_deadline}T23:59:59+05:30`,
    ...geography,
  };
}
