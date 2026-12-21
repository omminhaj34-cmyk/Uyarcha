/**
 * Responsive image helpers and accessibility alt fallbacks.
 * Keep relative/dependency-free so SSR Pages Functions and React share the same logic.
 */

export function imageAltFallback(
  primary?: string | null,
  fallback = "Uyarcha illustration",
): string {
  const cleaned = (primary ?? "").trim();
  return cleaned || fallback;
}

export function buildSupabaseSrcSet(
  src?: string | null,
  widths: readonly number[] = [400, 800, 1200],
  resize: "cover" | "contain" = "cover",
): string | undefined {
  if (!src) return undefined;
  try {
    const parsed = new URL(src);
    if (
      !parsed.hostname.includes("supabase.co") ||
      (!parsed.pathname.includes("/object/public/") &&
        !parsed.pathname.includes("/render/image/public/"))
    ) {
      return undefined;
    }

    const renderBase = parsed.pathname.replace(
      "/object/public/",
      "/render/image/public/",
    );

    const candidates = widths
      .filter((w) => Number.isFinite(w) && w > 0)
      .map((width) => {
        const candidateUrl = new URL(parsed.origin + renderBase);
        candidateUrl.searchParams.set("width", String(width));
        candidateUrl.searchParams.set("resize", resize);
        candidateUrl.searchParams.set("quality", "75");
        return `${candidateUrl.href} ${width}w`;
      });

    return candidates.length > 0 ? candidates.join(", ") : undefined;
  } catch {
    return undefined;
  }
}
