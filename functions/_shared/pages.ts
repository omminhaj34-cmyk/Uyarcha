export interface PagesEnvironment {
  ASSETS: { fetch(input: Request | URL | string): Promise<Response> };
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_ANON_KEY?: string;
}

export interface PagesContext {
  request: Request;
  env: PagesEnvironment;
}

export function pagesPreview(request: Request) {
  return new URL(request.url).hostname.endsWith(".pages.dev");
}

export function siteHeaders(request: Request, contentType: string, noIndex = false) {
  const headers = new Headers({
    "Content-Type": contentType,
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Content-Security-Policy": "object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
    "Strict-Transport-Security": "max-age=31536000",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), document-domain=()",
  });
  if (noIndex || pagesPreview(request)) headers.set("X-Robots-Tag", "noindex");
  return headers;
}

export function asset(context: PagesContext, pathname: string) {
  return context.env.ASSETS.fetch(new URL(pathname, context.request.url));
}

function supabaseRequest(env: PagesEnvironment, pathname: string, init?: RequestInit) {
  const base = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_ANON_KEY;
  if (!base || !key) throw new Error("Supabase public bindings are unavailable");
  const headers = new Headers(init?.headers);
  headers.set("apikey", key);
  if (key.startsWith("eyJ")) headers.set("Authorization", `Bearer ${key}`);
  return fetch(new URL(pathname, base), { ...init, headers, signal: AbortSignal.timeout(6500) });
}

export async function studyRead<T>(env: PagesEnvironment, endpoint: string, params: Record<string, string>, exactCount = false) {
  const response = await supabaseRequest(env, `/rest/v1/${endpoint}?${new URLSearchParams(params)}`,
    exactCount ? { headers: { Prefer: "count=exact" } } : {});
  if (!response.ok) {
    const failure: { code?: string } | null = await response.json().catch(() => null);
    throw new Error(`Supabase read returned ${response.status} ${failure?.code ?? ""}`);
  }
  const count = Number(response.headers.get("Content-Range")?.split("/")[1]);
  return { data: await response.json() as T, count };
}

export function escapeMarkup(value: string | number | undefined | null) {
  const escaping: Record<string, string> = {
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  };
  return String(value ?? "").replace(/[&<>"']/g, (character) => escaping[character]);
}
