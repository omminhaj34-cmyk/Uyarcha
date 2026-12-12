import { supabase } from "@/lib/supabase";
import { normalizeSearchQuery, uniqueSearchResults, SEARCH_PAGE_SIZE, type GlobalSearchResponse, type SearchType } from "@/lib/globalSearch";

export async function getGlobalSearch(
  query: string,
  type: SearchType,
  { signal, page = 1, suggestions = false }: { signal: AbortSignal; page?: number; suggestions?: boolean },
): Promise<GlobalSearchResponse> {
  const { data, error } = await supabase.rpc("global_search", {
    p_query: normalizeSearchQuery(query),
    p_type: type,
    p_limit: suggestions ? 8 : SEARCH_PAGE_SIZE,
    p_offset: (page - 1) * SEARCH_PAGE_SIZE,
    p_suggestions: suggestions,
  }).abortSignal(signal);

  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  if (!data || typeof data !== "object" || Array.isArray(data) || !Array.isArray(data.items)
    || !data.counts || typeof data.counts !== "object" || typeof data.notes_available !== "boolean") {
    throw new Error("The search service returned an incomplete response.");
  }
  const result = data as unknown as GlobalSearchResponse;
  return { ...result, items: uniqueSearchResults(result.items, suggestions) };
}
