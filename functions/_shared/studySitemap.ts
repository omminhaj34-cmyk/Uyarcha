import { SITE_URL } from "../../src/lib/seo";
import { asset, escapeMarkup, siteHeaders, studyRead, type PagesContext } from "./pages";

const batchSize = 1000;
const xmlDeclaration = '<?xml version="1.0" encoding="UTF-8"?>';
const sitemapNamespace = 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';
type StudyIndexRow = { path: string; updated_at: string };

function response(context: PagesContext, xml: string, status = 200) {
  const headers = siteHeaders(context.request, "application/xml; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  return new Response(context.request.method === "HEAD" ? null : xml, { headers, status });
}

function liveRows(context: PagesContext, offset = 0) {
  return studyRead<StudyIndexRow[]>(context.env, "study_index", {
    select: "path,updated_at", order: "path", offset: String(offset), limit: String(batchSize),
  }, true);
}

function nodes(rows: StudyIndexRow[]) {
  return rows.map((item) =>
    `  <url><loc>${escapeMarkup(new URL(item.path, SITE_URL).href)}</loc><lastmod>${new Date(item.updated_at).toISOString()}</lastmod></url>`).join("\n");
}

export async function combinedSitemap(context: PagesContext) {
  const fallback = await asset(context, "/sitemap.xml");
  if (!fallback.ok) return fallback;
  let xml = await fallback.text();
  try {
    const { data } = await studyRead<Array<{ notes_index_enabled: boolean }>>(context.env, "site_settings", {
      select: "notes_index_enabled", id: "eq.1", limit: "1",
    });
    const enabled = data[0]?.notes_index_enabled !== false;
    if (!enabled) xml = xml.replace(`  <url><loc>${SITE_URL}/notes/</loc></url>\n`, "");
    else if (!xml.includes(`<loc>${SITE_URL}/notes/</loc>`)) {
      xml = xml.replace("</urlset>", `  <url><loc>${SITE_URL}/notes/</loc></url>\n</urlset>`);
    }
    if (!enabled || new URL(context.request.url).searchParams.get("static") === "1") return response(context, xml);

    const indexed = await liveRows(context);
    const pageCount = Math.ceil((Number.isFinite(indexed.count) ? indexed.count : indexed.data.length) / batchSize);
    if (pageCount <= 1) return response(context, xml.replace("</urlset>", `${nodes(indexed.data)}\n</urlset>`));
    const pages = ["/sitemap.xml?static=1", ...Array.from({ length: pageCount }, (_, i) => `/notes-sitemap.xml?page=${i + 1}`)];
    return response(context, `${xmlDeclaration}\n<sitemapindex ${sitemapNamespace}>\n${pages.map((path) =>
      `  <sitemap><loc>${escapeMarkup(SITE_URL + path)}</loc></sitemap>`).join("\n")}\n</sitemapindex>\n`);
  } catch {
    return response(context, xml);
  }
}

export async function notesSitemap(context: PagesContext) {
  const page = Number(new URL(context.request.url).searchParams.get("page") || "1");
  const xml = (urls: string) => `${xmlDeclaration}\n<urlset ${sitemapNamespace}>\n${urls}\n</urlset>\n`;
  if (!Number.isSafeInteger(page) || page < 1 || page > 10000) return response(context, xml(""), 404);
  try {
    const indexed = await liveRows(context, (page - 1) * batchSize);
    return response(context, xml(nodes(indexed.data)), page > 1 && !indexed.data.length ? 404 : 200);
  } catch {
    return response(context, xml(""), 503);
  }
}
