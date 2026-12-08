import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { SITE_URL } from "../src/lib/seo";

const dist = path.resolve("dist");
const publisherId = "pub-8996208740213790";
const clientId = "ca-" + publisherId;
const scriptSrc = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + clientId;
const excluded = new Set(["admin/index.html", "404.html"]);
const htmlFiles = readdirSync(dist, { recursive: true }).filter((file) => file.endsWith(".html"));
const pages = new Set(htmlFiles.map((file) => file.split(path.sep).join("/")));
const sellerRecord = "google.com, " + publisherId + ", DIRECT, f08c47fec0942fa0";

assert.ok(readFileSync(path.join(dist, "ads.txt"), "utf8").split(/\r?\n/).includes(sellerRecord),
  "dist/ads.txt must contain the supplied publisher's seller record");
assert.ok(pages.has("index.html"), "The homepage must be in the production output");
assert.ok(pages.has("internships/index.html"), "The public internship alias must be in the production output");
for (const file of excluded) {
  assert.ok(pages.has(file), file + " must be in the production output");
}

const sitemap = new JSDOM(readFileSync(path.join(dist, "sitemap.xml"), "utf8"), { contentType: "application/xml" });
try {
  const locations = [...sitemap.window.document.getElementsByTagName("loc")];
  assert.ok(locations.length > 0, "The sitemap must include public pages");
  for (const location of locations) {
    const url = new URL(location.textContent);
    assert.equal(url.origin, SITE_URL);
    const file = decodeURIComponent(url.pathname.slice(1)) + "index.html";
    assert.ok(pages.has(file) && !excluded.has(file), "Sitemap URL has no public HTML: " + url.href);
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
      continue;
    }
    assert.equal(loaders.length, 1, file + " must contain one AdSense script");
    const [loader] = loaders;
    assert.equal(loader.parentElement, document.head, file + " must load AdSense in its initial head");
    assert.equal(loader.getAttribute("src"), scriptSrc, file);
    assert.ok(loader.hasAttribute("async"), file);
    assert.equal(loader.getAttribute("crossorigin"), "anonymous", file);
    if (file === "index.html") {
      assert.equal(document.querySelector('meta[name="google-adsense-account"]')?.getAttribute("content"), clientId);
    }
    publicPages++;
  } finally {
    dom.window.close();
  }
}

console.log(`Verified one official AdSense tag in each of ${publicPages} public HTML files, with matching ads.txt and zero manual placements.`);
