import type { Job } from "../types/job";

export const jobIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const publicJobColumns = "id,title,company_name,role,description,work_arrangement,employment_type,location,application_url,status,created_at,published_at,updated_at";
export const automationJobColumns = "source_url,application_deadline,last_verified_at,jobposting_details";

export function jobPath(id: string) {
  return `/jobs/${id.toLowerCase()}/`;
}

export function indiaDate(now = new Date()) {
  return new Date(now.getTime() + (5.5 * 60 * 60 * 1000)).toISOString().slice(0, 10);
}

export function isCurrentJob(job: Job, now = new Date()) {
  const published = !job.published_at || Date.parse(job.published_at) <= now.getTime();
  const current = !job.application_deadline || job.application_deadline >= indiaDate(now);
  const verified = !job.source_url || (job.last_verified_at && Date.parse(job.last_verified_at) >= now.getTime() - 7 * 86400_000);
  return job.status === "published" && published && current && Boolean(verified);
}

export function applicationLink(value?: string | null, httpsOnly = false) {
  try {
    const url = new URL(value || "");
    const schemes = httpsOnly ? ["https:"] : ["https:", "http:", "mailto:"];
    return schemes.includes(url.protocol) && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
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
  if (!isCurrentJob(job, now) || !details || details.date_posted > indiaDate(now)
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
    ...(job.application_deadline && { validThrough: `${job.application_deadline}T23:59:59+05:30` }),
    ...geography,
  };
}
