import type { QueryClient } from "@tanstack/react-query";

export const cmsMetricsKey = ["cms-dashboard"] as const;

export function refreshCmsOverview(client: QueryClient) {
  void client.invalidateQueries({ queryKey: cmsMetricsKey });
  void client.invalidateQueries({ queryKey: ["cms-activity"] });
}

export function refreshNoteLists(client: QueryClient) {
  refreshCmsOverview(client);
  for (const key of ["cms-notes", "cms-note", "study-resources", "public-note", "study-related", "global-search", "global-search-suggestions"]) {
    void client.invalidateQueries({ queryKey: [key] });
  }
}

export function refreshCurriculum(client: QueryClient) {
  for (const key of ["cms-curriculum-options", "cms-academic", "cms-academic-options", "cms-subject-curricula", "study-options", "study-scope"]) {
    void client.invalidateQueries({ queryKey: [key] });
  }
}
