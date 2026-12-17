import type { QueryClient } from "@tanstack/react-query";

export const cmsMetricsKey = ["cms-dashboard"] as const;

// CMS dashboard
export function refreshCmsOverview(client: QueryClient) {
  void client.invalidateQueries({
    queryKey: cmsMetricsKey,
  });

  void client.invalidateQueries({
    queryKey: ["cms-activity"],
  });
}

// Notes CMS
export function refreshNoteLists(client: QueryClient) {
  refreshCmsOverview(client);

  const keys = [
    "cms-notes",
    "cms-note",
    "study-resources",
    "public-note",
    "study-related",
    "global-search",
    "global-search-suggestions",
  ];

  for (const key of keys) {
    void client.invalidateQueries({
      queryKey: [key],
    });
  }
}

// Academic curriculum
export function refreshCurriculum(client: QueryClient) {
  const keys = [
    "cms-curriculum-options",
    "cms-academic",
    "cms-academic-options",
    "cms-subject-curricula",
    "study-options",
    "study-scope",
  ];

  for (const key of keys) {
    void client.invalidateQueries({
      queryKey: [key],
    });
  }
}

// Articles and blog posts
export function refreshPostLists(client: QueryClient) {
  refreshCmsOverview(client);

  const keys = [
    "admin-posts",
    "published-posts",
    "published-posts-infinite",
    "featured-posts",
    "trending-posts",
    "latest-posts-home",
    "trending-posts-home",
    "recent-posts-sidebar",
    "trending-posts-sidebar",
    "post",
    "related-posts",
    "global-search",
    "global-search-suggestions",
  ];

  for (const key of keys) {
    void client.invalidateQueries({
      queryKey: [key],
    });
  }
}