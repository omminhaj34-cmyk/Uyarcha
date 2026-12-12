import { asset, siteHeaders, type PagesContext } from "../_shared/pages";

const adminPaths = /^\/admin(?:\/(?:login|articles|jobs|internships|notes(?:\/new|\/edit\/[a-f0-9-]+)?|certificates|media|messages|users|activity|academic\/(?:universities|schemes|courses|branches|semesters|subjects|modules|categories)|analytics(?:\/(?:popular|downloads|job-clicks|adsense))?|settings(?:\/(?:seo|ads|security))?))?\/?$/i;

export async function onRequest(context: PagesContext) {
  if (!["GET", "HEAD"].includes(context.request.method)) return new Response(null, { status: 405, headers: { Allow: "GET, HEAD" } });
  const pathname = new URL(context.request.url).pathname;
  const exists = adminPaths.test(pathname);
  const shell = await asset(context, exists ? "/admin/" : "/404.html");
  const headers = siteHeaders(context.request, "text/html; charset=utf-8", true);
  headers.set("Cache-Control", "no-store");
  headers.set("Content-Security-Policy", "script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
  return new Response(context.request.method === "HEAD" ? null : shell.body, {
    status: exists && shell.ok ? 200 : 404, headers,
  });
}
