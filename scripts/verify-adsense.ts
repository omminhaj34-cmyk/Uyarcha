import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { pageAllowsAdSense, preferredArticleSlugs, publicPages as staticPages, SITE_URL } from "../src/lib/seo";

const dist = path.resolve("dist");
const publisherId = "pub-8996208740213790";
const clientId = "ca-" + publisherId;
const scriptSrc = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + clientId;
const excluded = new Set(["admin/index.html", "admin/login/index.html", "404.html"]);
const searchPage = "search/index.html";
const htmlFiles = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith(".html"));
const pages = new Set(htmlFiles.map((file) => file.split(path.sep).join("/")));
const sellerRecord = "google.com, " + publisherId + ", DIRECT, f08c47fec0942fa0";
const { ads_enabled: adsEnabled, notes_index_enabled: notesIndexEnabled } = JSON.parse(readFileSync(path.join(dist, "_build-settings.json"), "utf8"));

assert.equal(readFileSync(path.join(dist, "ads.txt"), "utf8").trimEnd(), sellerRecord);
assert.equal(readFileSync(path.join(dist, "robots.txt"), "utf8").replace(/\r\n/g, "\n").trimEnd(),
  `User-agent: *\nAllow: /\n\nSitemap: ${SITE_URL}/sitemap.xml\nSitemap: ${SITE_URL}/jobs-sitemap.xml`);
assert.ok(pages.has("index.html"), "The homepage must be in the production output");
assert.ok(pages.has("internships/index.html"), "The public internship alias must be in the production output");
assert.ok(pages.has(searchPage), "Direct search URLs must have a production page");
for (const file of excluded) {
  assert.ok(pages.has(file), file + " must be in the production output");
}

const sitemap = new JSDOM(readFileSync(path.join(dist, "sitemap.xml"), "utf8"), { contentType: "application/xml" });
const canonicalUrls = new Map<string, string>();
try {
  const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
  assert.equal(sitemap.window.document.documentElement.namespaceURI, namespace);
  const locations = [...sitemap.window.document.getElementsByTagNameNS(namespace, "loc")];
  for (const location of locations) {
    const url = new URL(location.textContent);
    assert.equal(url.origin, SITE_URL);
    assert.ok(url.pathname.endsWith("/") && !url.search && !url.hash, "Non-canonical sitemap URL: " + url.href);
    const file = decodeURIComponent(url.pathname.slice(1)) + "index.html";
    assert.ok(pages.has(file) && !excluded.has(file) && ![searchPage, "internships/index.html"].includes(file),
      "Sitemap URL must resolve to canonical public HTML: " + url.href);
    assert.ok(!canonicalUrls.has(file), "Duplicate sitemap URL: " + url.href);
    canonicalUrls.set(file, url.href);
  }
  for (const pathname of Object.keys(staticPages)) {
    if (pathname === "/notes/" && !notesIndexEnabled) continue;
    assert.ok(canonicalUrls.has(pathname.slice(1) + "index.html"), "Missing page from sitemap: " + pathname);
  }
} finally {
  sitemap.window.close();
}

let publicPages = 0;
for (const file of pages) {
  const dom = new JSDOM(readFileSync(path.join(dist, file), "utf8"));
  try {
    const { document } = dom.window;
    const loaders = document.querySelectorAll('script[src*="/pagead/js/adsbygoogle.js"]');
    assert.equal(document.querySelectorAll("ins.adsbygoogle, [data-ad-slot]").length, 0, file + " renders an ad slot");
    if (excluded.has(file)) {
      assert.equal(loaders.length, 0, file + " must skip AdSense");
      assert.equal(document.querySelectorAll('script[src*="googletagmanager.com"], script[data-uyarcha-analytics]').length, 0);
      assert.match(document.querySelector('meta[name="robots"]')?.getAttribute("content") || "", /\bnoindex\b/);
      continue;
    }
    let canonical = file === "internships/index.html" ? SITE_URL + "/internship/" : canonicalUrls.get(file);
    if (file === searchPage) {
      canonical = SITE_URL + "/search/";
      assert.match(document.querySelector('meta[name="robots"]')?.getAttribute("content") || "", /\bnoindex\b/);
    }
    if (file === "notes/index.html" && !notesIndexEnabled) {
      canonical = SITE_URL + "/notes/";
      assert.match(document.querySelector('meta[name="robots"]')?.getAttribute("content") || "", /\bnoindex\b/);
    }
    if (file.startsWith("article/") && !canonical) {
      const slug = file.slice("article/".length, -"/index.html".length);
      const preferredSlug = preferredArticleSlugs[slug];
      assert.ok(preferredSlug, file + " must be represented in the sitemap");
      canonical = canonicalUrls.get(`article/${preferredSlug}/index.html`);
    }
    assert.ok(canonical, file + " must be represented in the sitemap");
    assert.equal(document.querySelectorAll('link[rel="canonical"]').length, 1, file);
    assert.equal(document.querySelector('link[rel="canonical"]')?.getAttribute("href"), canonical, file);
    assert.equal(document.querySelector('meta[property="og:url"]')?.getAttribute("content"), canonical, file);
    assert.ok(document.title && document.querySelector('meta[name="description"]')?.getAttribute("content"), file + " needs SEO metadata");
    assert.ok(document.querySelector('main h1')?.textContent?.trim(), file + " must have visible content before JavaScript");
    if (file.startsWith("article/")) {
      const content = document.querySelector("article [data-article-content]");
      assert.ok(content?.textContent?.trim() || content?.querySelector("img"), file + " must contain the article body");
      const json = document.querySelector('script[type="application/ld+json"]')?.textContent;
      assert.ok(json, file + " must include article structured data");
      const structuredData = JSON.parse(json);
      assert.equal(structuredData["@type"], "BlogPosting", file);
      assert.equal(structuredData.mainEntityOfPage, canonical, file);
    }
    const showAds = adsEnabled && pageAllowsAdSense(new URL(canonical).pathname);
    assert.equal(loaders.length, showAds ? 1 : 0, file + " must match the AdSense loader setting");
    if (showAds) {
      const [loader] = loaders;
      assert.equal(loader.parentElement, document.head, file + " must load AdSense in its initial head");
      assert.equal(loader.getAttribute("src"), scriptSrc, file);
      assert.ok(loader.hasAttribute("async"), file);
      assert.equal(loader.getAttribute("crossorigin"), "anonymous", file);
    }
    if (file === "index.html") {
      assert.equal(document.querySelector('meta[name="google-adsense-account"]')?.getAttribute("content"), clientId);
    }
    publicPages++;
  } finally {
    dom.window.close();
  }
}

console.log(`Verified ads.txt, crawler rules, sitemap, metadata and prerendered content for ${publicPages} public HTML files. No manual ad placements.`);
