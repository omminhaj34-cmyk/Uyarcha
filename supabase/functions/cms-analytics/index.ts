import { cmsActor, cmsCors } from "../_shared/cmsAuth.ts";

type MetricRow = { dimensionValues?: Array<{ value: string }>; metricValues?: Array<{ value: string }> };
type GoogleReport = { rows?: MetricRow[] };
const tokenUrl = "https://oauth2.googleapis.com/token";

async function googleJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Google API returned ${response.status}`);
  return await response.json() as T;
}

async function googleToken(form: Record<string, string>) {
  const token = await googleJson<{ access_token: string }>(tokenUrl, {
    method: "POST", body: new URLSearchParams(form),
  });
  return token.access_token;
}

function base64Url(bytes: Uint8Array) {
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function analyticsToken(credentials: string) {
  const { client_email, private_key } = JSON.parse(credentials);
  const encoder = new TextEncoder();
  const body = (value: object) => base64Url(encoder.encode(JSON.stringify(value)));
  const now = Math.round(Date.now() / 1000);
  const payload = body({
    iss: client_email, scope: "https://www.googleapis.com/auth/analytics.readonly", aud: tokenUrl, iat: now, exp: now + 3600,
  });
  const unsigned = `${body({ alg: "RS256", typ: "JWT" })}.${payload}`;
  const keyBytes = Uint8Array.from(atob(private_key.replace(/-----[^-]+-----|\s+/g, "")), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey("pkcs8", keyBytes, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(unsigned));
  return googleToken({
    grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: `${unsigned}.${base64Url(new Uint8Array(signature))}`,
  });
}

async function googleAnalytics() {
  const property = Deno.env.get("GA4_PROPERTY_ID");
  const credentials = Deno.env.get("GA4_SERVICE_ACCOUNT_JSON");
  if (!property || !credentials) return { state: "integration_required" };
  if (!/^\d+$/.test(property)) throw new Error("GA4 property ID is invalid");
  const token = await analyticsToken(credentials);
  const url = `https://analyticsdata.googleapis.com/v1beta/properties/${property}:runReport`;
  const report = (metrics: string[], dimension?: string, byDate = false) => googleJson<GoogleReport>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      dateRanges: [{ startDate: "29daysAgo", endDate: "today" }],
      metrics: metrics.map((name) => ({ name })),
      ...(dimension ? {
        dimensions: [{ name: dimension }], limit: byDate ? 30 : 10,
        orderBys: byDate ? [{ dimension: { dimensionName: dimension } }] : [{ metric: { metricName: metrics[0] }, desc: true }],
      } : {}),
    }),
  });
  const [totals, daily, sources, pages] = await Promise.all([
    report(["totalUsers", "activeUsers", "screenPageViews"]),
    report(["screenPageViews"], "date", true),
    report(["sessions"], "sessionDefaultChannelGroup"),
    report(["screenPageViews"], "pagePath"),
  ]);
  const total = totals.rows?.[0]?.metricValues ?? [];
  const list = (item: GoogleReport) => (item.rows ?? []).map((row) => ({
    title: row.dimensionValues?.[0]?.value ?? "", count: Number(row.metricValues?.[0]?.value ?? 0),
  }));
  return {
    state: "ready", users: Number(total[0]?.value ?? 0), activeUsers: Number(total[1]?.value ?? 0), views: Number(total[2]?.value ?? 0),
    daily: list(daily).map(({ title, count }) => ({ date: `${title.slice(0, 4)}-${title.slice(4, 6)}-${title.slice(6)}`, views: count })),
    sources: list(sources), pages: list(pages),
  };
}

async function googleAdSense() {
  const rawAccount = Deno.env.get("ADSENSE_ACCOUNT_ID");
  const client_id = Deno.env.get("ADSENSE_CLIENT_ID");
  const client_secret = Deno.env.get("ADSENSE_CLIENT_SECRET");
  const refresh_token = Deno.env.get("ADSENSE_REFRESH_TOKEN");
  if (!rawAccount || !client_id || !client_secret || !refresh_token) return { state: "integration_required" };
  const account = rawAccount.replace(/^accounts\//, "");
  if (!/^pub-\d+$/.test(account)) throw new Error("AdSense account ID is invalid");
  const token = await googleToken({ client_id, client_secret, refresh_token, grant_type: "refresh_token" });
  const now = new Date();
  const start = new Date(now.valueOf() - 29 * 86_400_000);
  const params = new URLSearchParams();
  for (const [field, date] of [["startDate", start], ["endDate", now]] as const) {
    params.set(`${field}.year`, String(date.getUTCFullYear()));
    params.set(`${field}.month`, String(date.getUTCMonth() + 1));
    params.set(`${field}.day`, String(date.getUTCDate()));
  }
  params.append("metrics", "IMPRESSIONS");
  params.append("metrics", "ESTIMATED_EARNINGS");
  params.append("filters", "DOMAIN_NAME==uyarcha.tech");
  const report = await googleJson<{ totals?: { cells?: Array<{ value: string }> }; headers?: Array<{ currencyCode?: string; currency?: string }> }>(
    `https://adsense.googleapis.com/v2/accounts/${account}/reports:generate?${params}`,
    { headers: { Authorization: `Bearer ${token}` } },
  );
  return { state: "ready", impressions: Number(report.totals?.cells?.[0]?.value ?? 0), revenue: Number(report.totals?.cells?.[1]?.value ?? 0),
    currency: report.headers?.[1]?.currencyCode || report.headers?.[1]?.currency || null };
}

Deno.serve(async (request) => {
  const headers = cmsCors(request);
  if (!headers) return new Response(null, { status: 403 });
  if (request.method === "OPTIONS") return new Response(null, { headers });
  if (request.method !== "GET") return new Response(null, { headers, status: 405 });
  const actor = await cmsActor(request);
  if (actor?.role !== "super_admin") return new Response(null, { headers, status: 403 });
  const [analytics, ads] = await Promise.allSettled([googleAnalytics(), googleAdSense()]);
  return new Response(JSON.stringify({
    analytics: analytics.status === "fulfilled" ? analytics.value : { state: "error" },
    ads: ads.status === "fulfilled" ? ads.value : { state: "error" },
  }), { headers });
});
