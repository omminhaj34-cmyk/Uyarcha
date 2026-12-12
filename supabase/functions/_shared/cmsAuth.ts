import { createClient } from "npm:@supabase/supabase-js@2.99.1";

const url = Deno.env.get("SUPABASE_URL") ?? "";
const anon = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
const trusted = ["https://uyarcha.tech", "https://www.uyarcha.tech",
  ...(Deno.env.get("CMS_ALLOWED_ORIGINS") ?? "").split(",").map((origin) => origin.trim()).filter(Boolean)];
const previewHost = Deno.env.get("CMS_PREVIEW_HOST")?.toLowerCase();

export function cmsCors(request: Request) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Content-Type": "application/json",
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  });
  if (!origin) return headers;
  let hostname: string;
  try { hostname = new URL(origin).hostname; } catch { return null; }
  if (trusted.includes(origin) || /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)
    || (previewHost && origin.startsWith("https://") && (hostname === previewHost || hostname.endsWith(`.${previewHost}`)))) {
    headers.set("Access-Control-Allow-Origin", origin);
    return headers;
  }
  return null;
}

export async function cmsActor(request: Request) {
  const authorization = request.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return null;
  const client = createClient(url, anon, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await client.auth.getUser(authorization.slice(7));
  if (error || !data.user) return null;
  const role = await client.rpc("cms_role");
  if (role.error || !["super_admin", "editor", "contributor"].includes(role.data)) return null;
  return { id: data.user.id, role: role.data as "super_admin" | "editor" | "contributor" };
}

export function cmsService() {
  return createClient(url, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "", {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}
