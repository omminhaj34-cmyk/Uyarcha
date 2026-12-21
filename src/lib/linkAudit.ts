import { directoryPath, publicPages } from "./seo";

export interface LinkAuditDocument {
  relFile: string;
  html: string;
}

export interface LinkAuditReport {
  filesChecked: number;
  linksChecked: number;
  errors: string[];
}

const KNOWN_DYNAMIC_PREFIXES = [
  "/article/",
  "/author/",
  "/jobs/",
  "/notes/",
  "/blog/",
  "/search/",
  "/admin/",
];

function resolvesStaticOrDynamic(pathname: string, existingPaths: ReadonlySet<string>): boolean {
  if (pathname in publicPages || KNOWN_DYNAMIC_PREFIXES.some((prefix) => pathname.startsWith(prefix))) {
    return true;
  }
  const clean = pathname.replace(/^\/+/, "");
  if (!clean) return existingPaths.has("index.html");
  return existingPaths.has(clean) || existingPaths.has(`${clean}/index.html`);
}

export function auditHtmlDocuments(
  documents: readonly LinkAuditDocument[],
  existingPaths: ReadonlySet<string>,
): LinkAuditReport {
  const errors: string[] = [];
  let linksChecked = 0;

  for (const { relFile, html } of documents) {
    const parser = new DOMParser();
    const doc = parser.parseFromString(html, "text/html");

    const headings = doc.querySelectorAll("h1");
    if (headings.length > 1) {
      errors.push(`${relFile}: expected at most 1 <h1>, found ${headings.length}`);
    }

    for (const img of doc.querySelectorAll("img")) {
      const alt = img.getAttribute("alt");
      const isHidden = img.getAttribute("aria-hidden") === "true";
      if (!isHidden && (!alt || !alt.trim())) {
        errors.push(`${relFile}: image missing descriptive alt attribute (${img.getAttribute("src") ?? "no src"})`);
      }
    }

    for (const anchor of doc.querySelectorAll("a[href]")) {
      const href = (anchor.getAttribute("href") ?? "").trim();
      if (
        !href ||
        href.startsWith("#") ||
        href.startsWith("mailto:") ||
        href.startsWith("tel:") ||
        href.startsWith("https://") ||
        href.startsWith("http://")
      ) {
        continue;
      }
      linksChecked++;

      if (!href.startsWith("/")) {
        errors.push(`${relFile}: relative internal link without leading '/': ${href}`);
        continue;
      }

      const parsed = new URL(href, "https://uyarcha.tech");
      const normalized = parsed.pathname.includes(".") ? parsed.pathname : directoryPath(parsed.pathname);

      if (!parsed.pathname.includes(".") && parsed.pathname !== "/" && !parsed.pathname.endsWith("/")) {
        errors.push(`${relFile}: internal link missing trailing slash: ${href}`);
      }

      if (!resolvesStaticOrDynamic(normalized, existingPaths)) {
        errors.push(`${relFile}: broken internal link target ${href}`);
      }
    }
  }

  return {
    filesChecked: documents.length,
    linksChecked,
    errors,
  };
}
