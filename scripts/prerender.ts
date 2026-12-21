import fs from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { articlePath, pageAllowsAdSense, publicPages, serializeJson, SITE_URL } from "../src/lib/seo";
import type { Article } from "../src/types/post";

const dist = path.resolve("dist");

function postPath(post: Article) {
  const { slug } = post;
  const unsafePath = /[/\\:*?"<>|]/.test(slug) || [...slug].some((character) => character.charCodeAt(0) < 32);
  if (!slug || slug === "." || slug === ".." || unsafePath) {
    throw new Error("A published article has a slug that cannot be used as a file path.");
  }
  return articlePath(slug);
}

function writeSitemap(entries: Array<{ path: string; lastmod?: string }>) {
  const items = entries.map(({ path: urlPath, lastmod }) => {
    const loc = new URL(urlPath, SITE_URL).href;
    const parsed = lastmod ? new Date(lastmod) : null;
    const modTag = parsed && Number.isFinite(parsed.getTime()) ? `<lastmod>${parsed.toISOString()}</lastmod>` : "";
    return `  <url><loc>${loc}</loc>${modTag}</url>`;
  });
  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...items,
    "</urlset>",
    "",
  ].join("\n");
  fs.mkdirSync(dist, { recursive: true });
  fs.writeFileSync(path.join(dist, "sitemap.xml"), xml);
}

function readAdSenseConfig(template: string) {
  const ads = fs.readFileSync(path.join(dist, "ads.txt"), "utf8");
  const publisherId = ads.match(/^google\.com, (pub-\d{16}), DIRECT, f08c47fec0942fa0$/m)?.[1];
  if (!publisherId) throw new Error("public/ads.txt is missing the Google AdSense seller record.");

  const clientId = "ca-" + publisherId;
  const expectedSrc = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + clientId;
  const dom = new JSDOM(template, { includeNodeLocations: true });
  try {
    const { document } = dom.window;
    const loaders = document.querySelectorAll('script[src*="/pagead/js/adsbygoogle.js"]');
    const [loader] = loaders;
    if (loaders.length !== 1 || loader.parentElement !== document.head ||
        loader.getAttribute("src") !== expectedSrc || !loader.hasAttribute("async") ||
        loader.getAttribute("crossorigin") !== "anonymous") {
      throw new Error("index.html must include one official AdSense head script that matches public/ads.txt.");
    }

    const { startOffset, endOffset } = dom.nodeLocation(loader);
    const adFreeTemplate = template.slice(0, startOffset) + template.slice(endOffset);
    const privateTemplate = adFreeTemplate
      .replace(/<script\b[^>]*src="https:\/\/www\.googletagmanager\.com\/gtag\/js[^"]*"[^>]*>\s*<\/script>/, "")
      .replace(/<script data-uyarcha-analytics>[\s\S]*?<\/script>/, "");
    return { clientId, privateTemplate, adFreeTemplate };
  } finally {
    dom.window.close();
  }
}

function pageFile(pathname: string) {
  const parts = pathname.split("/").filter(Boolean).map(decodeURIComponent);
  return path.join(dist, ...parts, "index.html");
}

async function prerender() {
  process.env.NODE_ENV ??= "production";
  const renderer: typeof import("../src/entry-prerender") = await import("../dist-ssr/entry-prerender.js");
  const { loadPublishedPosts, loadStudyBuildSettings, createPageRenderer } = renderer;
  const [posts, settings] = await Promise.all([loadPublishedPosts(), loadStudyBuildSettings()]);
  const staticPaths = Object.keys(publicPages);
  const articles = posts.map((post) => ({ pathname: postPath(post), post }));
  const pagePaths = [...staticPaths, ...articles.map(({ pathname }) => pathname)];
  if (new Set(pagePaths.map((url) => url.toLowerCase())).size !== pagePaths.length) {
    throw new Error("Multiple published pages resolve to the same output path.");
  }
  const sitemapUrls = [
    ...staticPaths
      .filter(
        (pathname) =>
          (pathname !== "/notes/" || settings.notes_index_enabled) &&
          (pathname !== "/certificates/" || settings.certificates_visible !== false),
      )
      .map((pathname) => ({ path: pathname })),
    ...articles
      .filter(({ post }) => !post.canonicalSlug)
      .map(({ pathname, post }) => ({
        path: pathname,
        lastmod: post.updated_at ? String(post.updated_at) : undefined,
      })),
  ];

  if (process.argv.includes("--sitemap-only")) {
    writeSitemap(sitemapUrls);
    console.log("Generated sitemap with " + sitemapUrls.length + " URLs.");
    return;
  }

  const templatePath = path.join(dist, "index.html");
  const savedTemplatePath = path.join(dist, "_notes-template");
  let template = fs.readFileSync(templatePath, "utf8");
  if (
    (!template.includes("<title>Uyarcha</title>") || !template.includes('<div id="root"></div>')) &&
    fs.existsSync(savedTemplatePath)
  ) {
    template = fs.readFileSync(savedTemplatePath, "utf8");
  }
  if (!template.includes("<title>Uyarcha</title>") || !template.includes('<div id="root"></div>')) {
    throw new Error("Base dist/index.html template not found. Run vite build first.");
  }
  const { clientId, privateTemplate } = readAdSenseConfig(template);
  const renderPage = await createPageRenderer(posts, settings);
  fs.writeFileSync(savedTemplatePath, template);
  fs.writeFileSync(path.join(dist, "_build-settings.json"), JSON.stringify({
    ads_enabled: settings.ads_enabled,
    notes_index_enabled: settings.notes_index_enabled,
    certificates_visible: settings.certificates_visible !== false,
  }));
  const pages: Array<{ pathname: string; post?: Article; shell?: boolean; statusPage?: boolean }> = [
    ...staticPaths.map((pathname) => ({ pathname })),
    ...articles,
    { pathname: "/internships/" },
    { pathname: "/search/" },
    { pathname: "/admin/", shell: true },
    { pathname: "/admin/login/", shell: true },
    { pathname: "/404.html", statusPage: true },
  ];
  for (const { pathname, post, shell, statusPage } of pages) {
    const { head, body, state } = await renderPage(pathname, post);
    if (post && !body.includes("<article ")) throw new Error("Article failed to render at " + pathname);

    const accountMeta =
      pathname === "/" && !template.includes('name="google-adsense-account"')
        ? '\n    <meta name="google-adsense-account" content="' + clientId + '" />'
        : "";
    const prerenderPath = shell || statusPage ? "" : ' data-prerender-path="' + pathname + '"';
    const root = '<div id="root"' + prerenderPath + ">" + (shell ? "" : body) + "</div>";
    const stateTag = state.queries.length
      ? '\n    <script type="application/json" id="prerender-state">' + serializeJson(state) + "</script>"
      : "";
    const html = (shell || statusPage ? privateTemplate : template)
      .replace("<title>Uyarcha</title>", () => head + accountMeta)
      .replace('<div id="root"></div>', () => root + stateTag);

    const file = statusPage ? path.join(dist, "404.html") : pageFile(pathname);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, html);
  }

  writeSitemap(sitemapUrls);
  console.log(`Prerendered ${pagePaths.length} public routes with ${articles.length} articles and ${sitemapUrls.length} canonical sitemap URLs.`);
}

prerender().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
