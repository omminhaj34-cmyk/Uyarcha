import { directoryPath, serializeJson, SITE_URL } from "../../src/lib/seo";
import { normalizeDriveLink } from "../../src/lib/driveLink";
import { sanitizeHtml } from "./sanitizeHtml";
import { parseFragment, type DefaultTreeAdapterMap } from "parse5";
import {
  defaultStudySettings, parseStudyPath, publicResourceColumns, readStudyBrowse, resourcePath, studyCrumbs,
  studyPageSize, studyPath, studyResourceMeta, studySlug, trackFilters,
  type ResourceCardData, type StudyFilter, type StudyOption, type StudyResource, type StudySettings, type StudyTrack,
} from "../../src/lib/study";
import { asset, escapeMarkup as esc, siteHeaders, studyRead, type PagesContext } from "./pages";

type Crumbs = Array<{ label: string; path: string }>;

const publicNav = [
  ["/", "Home"], ["/jobs/", "Jobs"], ["/notes/", "Notes"], ["/certificates/", "Certificate"],
  ["/about/", "About"], ["/contact/", "Contact"], ["/privacy-policy/", "Privacy Policy"],
];

function breadcrumbList(crumbs: Crumbs) {
  return `<nav aria-label="Breadcrumb"><ol class="mb-5 flex flex-wrap gap-3 text-sm text-muted-foreground">${crumbs.map((item) => (
    `<li><a class="hover:text-accent" href="${esc(item.path)}">${esc(item.label)}</a></li>`
  )).join("")}</ol></nav>`;
}

function publicFrame(content: string, path: string) {
  const active = path.startsWith("/notes/") ? "/notes/" : path.startsWith("/jobs/") ? "/jobs/" : path;
  return `<header class="border-b border-border bg-card"><nav aria-label="Main navigation" class="container flex min-h-16 flex-wrap items-center gap-4 py-3">
    <a class="mr-3 font-display text-2xl font-bold" href="/">Uyarcha</a>
    ${publicNav.map(([url, text]) => `<a class="rounded-sm text-sm font-semibold hover:text-accent" href="${url}"${url === active ? ' aria-current="page"' : ""}>${text}</a>`).join("")}
  </nav></header><main class="container max-w-6xl space-y-6 py-10">${content}</main>`;
}

function driveLink(note: Pick<ResourceCardData, "external_url">) {
  const url = normalizeDriveLink(note.external_url);
  return url ? `<a class="inline-flex rounded-md bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground" href="${esc(url)}" target="_blank" rel="noopener noreferrer">Open Resource</a>`
    : `<span class="text-sm text-muted-foreground">Google Drive link unavailable</span>`;
}

function resourceCards(notes: ResourceCardData[]) {
  return `<div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">${notes.map((note) => {
    const type = [note.category_name, note.module_number && `Module ${note.module_number}`].filter(Boolean).join(" · ");
    return `<article class="rounded-xl border border-border bg-card p-5">
    ${type ? `<p class="text-xs font-semibold text-muted-foreground">${esc(type)}</p>` : ""}
    <h3 class="mt-2 font-display text-lg font-bold"><a href="${resourcePath(note.slug)}">${esc(note.title)}</a></h3>
    ${note.subject_code ? `<p class="mt-1 text-sm text-muted-foreground">${esc(note.subject_code)}</p>` : ""}
    ${note.description ? `<p class="mt-2 text-sm text-muted-foreground">${esc(note.description)}</p>` : ""}
    <p class="mt-3">${driveLink(note)}</p>
  </article>`;
  }).join("")}</div>`;
}

async function page(context: PagesContext, props: {
  status?: number; title: string; description: string; path: string; image?: string; content: string;
  noIndex?: boolean; ads?: boolean; crumbs?: Crumbs; structured?: object[];
  data?: { id: "job-page-data"; value: unknown };
}) {
  const html = await asset(context, "/_notes-template");
  if (!html.ok) throw new Error("The Notes HTML template is missing");
  const template = await html.text();
  const canonical = new URL(props.path, SITE_URL).href;
  const socialImage = props.image || `${SITE_URL}/favicon.jpeg`;
  const structured = [...(props.structured ?? [])];
  if (props.crumbs && props.crumbs.length > 1) {
    structured.push({
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: props.crumbs.map((item, i) => ({
        "@type": "ListItem", position: i + 1, name: item.label, item: new URL(item.path, SITE_URL).href,
      })),
    });
  }
  const metadata = [
    `<title>${esc(props.title)}</title>`,
    `<meta name="description" content="${esc(props.description)}">`,
    `<link rel="canonical" href="${esc(canonical)}">`,
    props.noIndex ? '<meta name="robots" content="noindex, follow">' : "",
    ...[["title", props.title], ["description", props.description], ["url", canonical], ["image", socialImage], ["type", "website"], ["site_name", "Uyarcha"]]
      .map(([name, value]) => `<meta property="og:${name}" content="${esc(value)}">`),
    `<meta name="twitter:card" content="${props.image ? "summary_large_image" : "summary"}">`,
    ...[["title", props.title], ["description", props.description], ["image", socialImage]]
      .map(([name, value]) => `<meta name="twitter:${name}" content="${esc(value)}">`),
    ...structured.map((entry) => `<script type="application/ld+json">${serializeJson(entry)}</script>`),
  ].join("\n");
  const source = props.ads === false ? template.replace(/<script\b[^>]*src="https:\/\/pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js[^"]*"[^>]*>\s*<\/script>/, "") : template;
  const headers = siteHeaders(context.request, "text/html; charset=utf-8", props.noIndex);
  headers.set("Cache-Control", "no-store");

  if (props.status === 503) {
    headers.set("Retry-After", "60");
  }
  const initialData = props.data ? `<script type="application/json" id="${props.data.id}">${serializeJson(props.data.value)}</script>` : "";
  const body = source.replace("<title>Uyarcha</title>", () => metadata)
    .replace('<div id="root"></div>', () => `<div id="root">${publicFrame(props.content, props.path)}</div>${initialData}`);
  return new Response(context.request.method === "HEAD" ? null : body, { status: props.status ?? 200, headers });
}

export { page as renderPublicPage };

function unavailable(context: PagesContext, status: 404 | 503) {
  const title = status === 404 ? "Study resource not found" : "Study resources temporarily unavailable";
  return page(context, { status, title: `${title} | Uyarcha`, description: title, path: "/notes/", noIndex: true, ads: false,
    content: `<h1 class="font-display text-4xl font-bold">${title}</h1><p><a class="underline" href="/notes/">Browse study resources</a></p>` });
}

async function getSettings(context: PagesContext) {
  const { data } = await studyRead<StudySettings[]>(context.env, "site_settings", {
    select: "notes_heading,notes_intro,notes_index_enabled,ads_enabled", id: "eq.1", limit: "1",
  });
  return data[0] ?? defaultStudySettings;
}

function notePlainText(html: string): string {
  type Node = DefaultTreeAdapterMap["childNode"];

  const blocks = new Set([
    "p", "li", "h1", "h2", "h3",
    "h4", "h5", "h6", "blockquote", "pre",
    "ul", "ol", "div",
  ]);

  function read(node: Node): string {
    if (node.nodeName === "#text" && "value" in node) {
      return node.value;
    }

    if ("tagName" in node) {
      if (node.tagName === "br") return "\n";

      const text = node.childNodes.map(read).join("");

      return blocks.has(node.tagName)
        ? text + "\n"
        : text;
    }

    return "";
  }

  return parseFragment(html)
    .childNodes
    .map(read)
    .join("")
    .trim();
}

async function resourcePage(context: PagesContext, slug: string, settings: StudySettings) {
  const { data } = await studyRead<StudyResource[]>(context.env, "public_notes", { slug: `eq.${slug}`, limit: "1" });
  const note = data[0];
  if (!note) return unavailable(context, 404);

  const sanitizedContent = sanitizeHtml(note.content);

  const meta = studyResourceMeta({
    ...note,
    content: sanitizedContent,
  });
  const crumbs = [...studyCrumbs(note, trackFilters(note)), { label: note.title, path: resourcePath(note.slug) }];
  const related = note.subject_id ? (await studyRead<ResourceCardData[]>(context.env, "public_notes", {
    select: publicResourceColumns, subject_id: `eq.${note.subject_id}`, id: `neq.${note.id}`, order: "published_at.desc,id", limit: "3",
  }).catch(() => ({ data: [] }))).data : [];
  const plainText = notePlainText(sanitizedContent);
  const body = plainText ? `<p class="max-w-3xl whitespace-pre-wrap">${esc(plainText)}</p>` : "";
  const details = [note.subject_code, note.subject_name, note.category_name, note.module_number && `Module ${note.module_number}`,
    note.exam_session, note.academic_year].filter(Boolean).join(" · ");
  const content = `${breadcrumbList(crumbs)}<article class="space-y-4">
    ${details ? `<p class="text-sm font-semibold text-muted-foreground">${esc(details)}</p>` : ""}
    <h1 class="font-display text-4xl font-bold sm:text-5xl">${esc(note.title)}</h1>
    ${note.description ? `<p class="max-w-3xl text-lg text-muted-foreground">${esc(note.description)}</p>` : ""}
    <div class="rounded-xl border border-border bg-card p-4">${driveLink(note)}</div>${body}</article>
    ${related.length ? `<section class="space-y-4"><h2 class="font-display text-2xl font-bold">Related study materials</h2>${resourceCards(related)}</section>` : ""}`;
  return page(context, { ...meta, content, crumbs, ads: false,
    noIndex: !note.allow_index || !settings.notes_index_enabled,
    structured: [{ "@context": "https://schema.org", "@type": "LearningResource", "name": note.title, "description": meta.description,
      "url": new URL(meta.path, SITE_URL).href, "datePublished": note.published_at, "about": note.subject_name || undefined,
      "learningResourceType": note.category_name || undefined, "isAccessibleForFree": true,
      ...(note.author ? { author: { "@type": "Person", name: note.author } } : {}) }],
  });
}

async function browsePage(context: PagesContext, pathFilters: StudyFilter, url: URL, settings: StudySettings) {
  const branch = url.searchParams.get("branch");
  const { filters, search, kind, module } = readStudyBrowse(pathFilters, url.searchParams);
  const scope = filters.university ? (await studyRead<StudyTrack[]>(context.env, "rpc/study_matches", {
    p_filters: JSON.stringify(filters), limit: "1",
  })).data[0] : null;
  if (filters.university && !scope) return unavailable(context, 404);
  const crumbs = studyCrumbs(scope ?? {}, filters);
  const heading = scope ? crumbs[crumbs.length - 1].label : settings.notes_heading;
  const description = (filters.subject && scope?.subject_description) || settings.notes_intro;
  const next = !filters.university ? "university" : !filters.scheme ? "scheme" : !filters.course ? "course" : !filters.branch ? "branch" : !filters.semester ? "semester" : !filters.subject ? "subject" : null;
  const [{ data: notes }, { data: options }] = await Promise.all([
    studyRead<ResourceCardData[]>(context.env, "rpc/study_resource_page", {
      p_filters: JSON.stringify(filters), p_query: search, p_kind: kind ?? "",
      ...(module ? { p_module: String(module) } : {}), p_limit: String(studyPageSize), select: publicResourceColumns,
    }),
    next ? studyRead<StudyOption[]>(context.env, "rpc/study_options", {
      p_level: next, p_filters: JSON.stringify(filters), limit: "50",
    }) : Promise.resolve({ data: [] }),
  ]);
  const content = `${breadcrumbList(crumbs)}<h1 class="font-display text-4xl font-bold sm:text-5xl">${esc(heading)}</h1>
    <p class="max-w-3xl text-lg text-muted-foreground">${esc(description)}</p>
    <form action="${esc(studyPath(pathFilters))}" class="flex max-w-2xl gap-2" role="search">
      ${kind ? `<input type="hidden" name="kind" value="${esc(kind)}">` : ""}
      ${branch ? `<input type="hidden" name="branch" value="${esc(branch)}">` : ""}
      ${module ? `<input type="hidden" name="module" value="${module}">` : ""}
      <input type="search" class="min-w-0 flex-1 rounded-md border border-border bg-card px-3 py-2" aria-label="Search subjects and notes" name="search" maxlength="120" value="${esc(search)}" placeholder="Search notes by title, topic, or subject">
      <button type="submit" class="rounded-md bg-primary px-4 py-2 text-primary-foreground">Search</button>
    </form>
    ${next && options.length ? `<nav aria-label="Academic filters" class="flex flex-wrap gap-2">${options.map((item) => (
      `<a class="rounded-md border border-border px-3 py-2 text-sm font-semibold" href="${esc(studyPath({ ...filters, [next]: item.value }, search, kind))}">${esc(item.label)}</a>`
    )).join("")}</nav>` : ""}
    <section class="space-y-3"><h2 class="font-display text-2xl font-bold">${scope || kind || search ? "Study materials" : "All Notes"}</h2>
      ${notes.length ? resourceCards(notes) : "<p>No matching study materials are listed here yet.</p>"}</section>`;
  return page(context, { title: scope ? `${heading} Study Resources | Uyarcha` : "Study Resources and KTU Notes | Uyarcha",
    description, path: studyPath(pathFilters), content, crumbs, noIndex: !settings.notes_index_enabled || Boolean(url.search), ads: settings.ads_enabled });
}

export async function notesPage(context: PagesContext) {
  if (!["GET", "HEAD"].includes(context.request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const url = new URL(context.request.url);
  const pathname = directoryPath(url.pathname);
  const match = pathname.match(/^\/notes\/resource\/([a-z0-9-]+)\/$/);
  const filters = parseStudyPath(pathname);
  try {
    if (match && studySlug.test(match[1])) {
      return await resourcePage(context, match[1], await getSettings(context));
    }
    if (!filters) return await unavailable(context, 404);
    return await browsePage(context, filters, url, await getSettings(context));
  } catch {
    try {
      return await unavailable(context, 503);
    } catch {
      const headers = siteHeaders(
        context.request,
        "text/plain; charset=utf-8",
        true,
      );

      headers.set("Cache-Control", "no-store");
      headers.set("Retry-After", "60");

      return new Response(
        context.request.method === "HEAD"
          ? null
          : "Study resources temporarily unavailable",
        {
          status: 503,
          headers,
        },
      );
    }
  }
}
