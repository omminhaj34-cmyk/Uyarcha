/**
 * Shared homepage section deduplication helpers.
 * Relative/dependency-free so React, prerender, and Cloudflare Pages Functions stay aligned.
 */

export interface HomeFeedInput<T extends { id: string }> {
  featured: readonly T[];
  trending: readonly T[];
  latest: readonly T[];
}

export interface HomeFeedLimits {
  featuredLimit?: number;
  trendingLimit?: number;
  latestLimit?: number;
}

export interface HomeFeedResult<T extends { id: string }> {
  featured: T[];
  trending: T[];
  latest: T[];
  displayedIds: Set<string>;
}

export function dedupeHomeSections<T extends { id: string }>(
  input: HomeFeedInput<T>,
  limits: HomeFeedLimits = {},
): HomeFeedResult<T> {
  const featuredLimit = limits.featuredLimit ?? 3;
  const trendingLimit = limits.trendingLimit ?? 4;
  const latestLimit = limits.latestLimit ?? 10;

  const seen = new Set<string>();

  const takeUnique = (items: readonly T[], limit: number): T[] => {
    const result: T[] = [];
    for (const item of items) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      result.push(item);
      if (result.length >= limit) break;
    }
    return result;
  };

  const featured = takeUnique(input.featured, featuredLimit);
  const trending = takeUnique(input.trending, trendingLimit);
  const latest = takeUnique(input.latest, latestLimit);

  return {
    featured,
    trending,
    latest,
    displayedIds: seen,
  };
}
