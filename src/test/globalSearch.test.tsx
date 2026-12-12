import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { HelmetProvider } from "react-helmet-async";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import GlobalSearchBox from "@/components/GlobalSearchBox";
import SearchPage from "@/pages/SearchPage";
import {
  highlightedParts, normalizeSearchQuery, searchHref, searchPage, searchResultHref, searchType, uniqueSearchResults,
  type GlobalSearchResponse, type GlobalSearchResult,
} from "@/lib/globalSearch";

const { getGlobalSearch } = vi.hoisted(() => ({ getGlobalSearch: vi.fn() }));
vi.mock("@/lib/globalSearchApi", () => ({ getGlobalSearch }));

const article: GlobalSearchResult = {
  id: "article-1", type: "articles", title: "Cybersecurity introduction", slug: "cybersecurity",
  description: "Cybersecurity essentials", details: ["Technology"],
};
const job: GlobalSearchResult = {
  id: "job-1", type: "jobs", title: "Cybersecurity engineer", slug: null,
  description: "Support a cybersecurity team", details: ["Internship"],
};
const results: GlobalSearchResponse = {
  items: [article, job], counts: { all: 2, articles: 1, jobs: 1, certificates: 0, notes: 0 }, notes_available: true,
};

function renderAt(path: string, page = false, close?: () => void) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  return render(
    <QueryClientProvider client={client}>
      <HelmetProvider>
        <MemoryRouter initialEntries={[path]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <Routes>
            <Route path="/search/*" element={page ? <SearchPage /> : <GlobalSearchBox source="navbar" type="all" onClose={close} />} />
          </Routes>
        </MemoryRouter>
      </HelmetProvider>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  getGlobalSearch.mockReset();
  getGlobalSearch.mockResolvedValue(results);
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("global search parameters and links", () => {
  it("normalizes input and keeps category and paging in the URL", () => {
    expect(normalizeSearchQuery("   cyber    security  ")).toBe("cyber security");
    expect(searchType("jobs")).toBe("jobs");
    expect(searchType("invalid")).toBe("all");
    expect(searchPage("-1")).toBe(1);
    expect(searchPage("99999999999")).toBe(1);
    expect(searchHref("cyber security", "notes", 2)).toBe("/search/?q=cyber+security&type=notes&page=2");
  });

  it("routes each type to its existing public destination", () => {
    expect(searchResultHref(article)).toBe("/article/cybersecurity/");
    expect(searchResultHref(job)).toBe("/jobs/#job-job-1");
    expect(searchResultHref({ ...job, type: "certificates", id: "cert-1" })).toBe("/certificates/#certificate-cert-1");
    expect(searchResultHref({ ...article, type: "notes" })).toBe("/notes/resource/cybersecurity/");
  });

  it("highlights mixed-case substrings and treats punctuation literally", () => {
    expect(highlightedParts("Learn CYBER with C++", "cyb C++").filter((part) => part.match).map((part) => part.text)).toEqual(["CYB", "C++"]);
    expect(highlightedParts("<img src=x>", "img")[1]).toEqual({ text: "img", match: true });
  });

  it("shows a record once and prefers the existing canonical article in suggestions", () => {
    const alias = { ...article, slug: "ai-vs-human-jobs-what-will-actually-change-by-2030" };
    const canonical = { ...alias, id: "article-2", slug: `${alias.slug}-1` };
    expect(uniqueSearchResults([alias, canonical, job, job], true)).toEqual([canonical, job]);
    expect(uniqueSearchResults([alias, job, job], true)).toEqual([alias, job]);
  });
});

describe("autocomplete", () => {
  it("waits 300 ms after two characters and supports the keyboard and clear control", async () => {
    vi.useFakeTimers();
    const close = vi.fn();
    renderAt("/search/", false, close);
    const input = screen.getByRole("combobox", { name: "Search Uyarcha" });
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "c" } });
    await act(() => vi.advanceTimersByTimeAsync(400));
    expect(getGlobalSearch).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "cy" } });
    await act(() => vi.advanceTimersByTimeAsync(299));
    expect(getGlobalSearch).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(10));
    expect(getGlobalSearch).toHaveBeenCalledWith("cy", "all", expect.objectContaining({ suggestions: true }));
    await act(() => vi.advanceTimersByTimeAsync(1));
    vi.useRealTimers();
    const options = await screen.findAllByRole("option");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "ArrowDown" });
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Escape" });
    expect(close).toHaveBeenCalledOnce();
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(input).toHaveValue("");
  });

  it("aborts the previous request as soon as the query changes", async () => {
    let firstSignal: AbortSignal | undefined;
    getGlobalSearch.mockImplementationOnce((_, __, { signal }) => {
      firstSignal = signal;
      return new Promise(() => undefined);
    });
    renderAt("/search/");
    const input = screen.getByRole("combobox");
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: "cy" } });
    await waitFor(() => expect(firstSignal).toBeDefined());
    fireEvent.change(input, { target: { value: "cyber" } });
    expect(firstSignal?.aborted).toBe(true);
    await waitFor(() => expect(getGlobalSearch).toHaveBeenCalledWith("cyber", "all", expect.objectContaining({ suggestions: true })));
    expect(await screen.findAllByRole("option")).toHaveLength(2);
  });
});

describe("direct search results", () => {
  it("loads the URL category, retains aggregate counts, and updates on tab selection", async () => {
    getGlobalSearch.mockResolvedValueOnce({ ...results, items: [job] });
    renderAt("/search?q=cyber&type=jobs", true);
    expect(await screen.findByRole("link", { name: /cybersecurity engineer/i })).toHaveAttribute("href", "/jobs/#job-job-1");
    expect(screen.getByRole("link", { name: "All 2" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Jobs 1" })).toHaveAttribute("aria-current", "page");
    fireEvent.click(screen.getByRole("link", { name: "Articles 1" }));
    await waitFor(() => expect(getGlobalSearch).toHaveBeenLastCalledWith("cyber", "articles", expect.objectContaining({ page: 1 })));
  });

  it("renders a friendly empty state", async () => {
    getGlobalSearch.mockResolvedValue({
      items: [], counts: { all: 0, articles: 0, jobs: 0, certificates: 0, notes: 0 }, notes_available: true,
    });
    renderAt("/search?q=unmatched&type=all", true);
    expect(await screen.findByRole("heading", { name: "No matching results" })).toBeVisible();
  });

  it("reports a recoverable error and renders results after retry", async () => {
    getGlobalSearch.mockRejectedValueOnce(new Error("Server connection interrupted"));
    renderAt("/search?q=cyber&type=all", true);
    expect(await screen.findByRole("alert")).toHaveTextContent("Search is temporarily unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: /cybersecurity introduction/i })).toBeVisible();
  });

  it("tracks category and result interactions without sending the query or referrer parameters", async () => {
    const tag = vi.fn();
    vi.stubGlobal("gtag", tag);
    localStorage.setItem("uyarcha_cookie_consent", "accepted");
    const privateQuery = "person@example.test";
    renderAt(`/search?q=${encodeURIComponent(privateQuery)}&type=all`, true);
    const result = await screen.findByRole("link", { name: /cybersecurity introduction/i });
    await waitFor(() => expect(tag).toHaveBeenCalledWith("event", "global_search", expect.objectContaining({ search_category: "all" })));
    result.addEventListener("click", (event) => event.preventDefault());
    fireEvent.click(result);
    expect(tag).toHaveBeenCalledWith("event", "global_search_result_click", expect.objectContaining({ result_type: "articles", result_position: 1 }));
    fireEvent.click(screen.getByRole("link", { name: "Jobs 1" }));
    expect(tag).toHaveBeenCalledWith("event", "global_search_category", expect.objectContaining({ search_category: "jobs" }));
    expect(JSON.stringify(tag.mock.calls)).not.toContain(privateQuery);
    expect(JSON.stringify(tag.mock.calls)).not.toContain(encodeURIComponent(privateQuery));
  });
});
