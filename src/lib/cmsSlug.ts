export const CMS_SLUG_MAX_LENGTH = 120;
export const CMS_SLUG_ERROR = "Use up to 120 lowercase letters and numbers separated by single hyphens, or leave the URL slug blank.";

const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

export function cmsSlug(text: string) {
  return text.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, CMS_SLUG_MAX_LENGTH).replace(/-$/, "");
}

export function isCmsSlug(value: string) {
  return value.length <= CMS_SLUG_MAX_LENGTH && value === value.trim()
    && /^[a-z0-9]+(-[a-z0-9]+)*$/.test(value) && !reserved.test(value);
}

export function suggestNoteSlug(title: string) {
  const slug = cmsSlug(title);
  if (!slug) return "note";
  return reserved.test(slug) ? `${slug}-note` : slug;
}
