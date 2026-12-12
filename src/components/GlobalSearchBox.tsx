import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight, Search, X } from "lucide-react";
import { useMatch, useNavigate } from "react-router-dom";
import { trackAnalyticsEvent } from "@/lib/analytics";
import {
  highlightedParts, normalizeSearchQuery, RESULT_TYPE_LABELS, searchHref, searchResultHref, searchResultKey,
  SEARCH_MAX_LENGTH, SEARCH_MIN_LENGTH, SEARCH_PLACEHOLDER, type GlobalSearchResult, type SearchType,
} from "@/lib/globalSearch";
import { getGlobalSearch } from "@/lib/globalSearchApi";

export function SearchHighlight({ text, query }: { text: string; query: string }) {
  return <>{highlightedParts(text, query).map((part, index) => part.match ? (
    <mark key={index} className="rounded-sm bg-accent/25 text-foreground">{part.text}</mark>
  ) : part.text)}</>;
}

interface GlobalSearchBoxProps {
  type: SearchType;
  initialQuery?: string;
  autoFocus?: boolean;
  source: "navbar" | "results";
  onClose?: () => void;
  categories?: ReactNode;
}

export default function GlobalSearchBox({ type, initialQuery = "", autoFocus, source, onClose, categories }: GlobalSearchBoxProps) {
  const [value, setValue] = useState(initialQuery);
  const [debounced, setDebounced] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [showSuggestions, setShowSuggestions] = useState(Boolean(autoFocus));
  const input = useRef<HTMLInputElement>(null);
  const listId = useId();
  const navigate = useNavigate();
  const onSearchPage = useMatch("/search");
  const query = normalizeSearchQuery(value);
  const eligible = showSuggestions && query.length >= SEARCH_MIN_LENGTH;
  const term = eligible && query === debounced ? query : "";
  const suggestions = useQuery({
    queryKey: ["global-search-suggestions", term, type],
    queryFn: ({ signal }) => getGlobalSearch(term, type, { signal, suggestions: true }),
    enabled: Boolean(term),
    retry: false,
    staleTime: 20_000,
    refetchOnWindowFocus: false,
  });
  const items = term ? suggestions.data?.items ?? [] : [];
  const expanded = items.length > 0 && showSuggestions;
  const active = expanded ? items[activeIndex] : undefined;

  useEffect(() => {
    if (!eligible) return;
    const timeout = window.setTimeout(() => setDebounced(query), 300);
    return () => window.clearTimeout(timeout);
  }, [query, eligible]);

  useEffect(() => {
    setActiveIndex(-1);
  }, [term, type, showSuggestions]);

  function openResult(result: GlobalSearchResult, index: number) {
    trackAnalyticsEvent("global_search_result_click", {
      source: "autocomplete", search_category: type, result_type: result.type, result_position: index + 1,
    });
    onClose?.();
    window.location.assign(searchResultHref(result));
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (query.length < SEARCH_MIN_LENGTH) {
      input.current?.setCustomValidity("Enter at least two characters to search.");
      input.current?.reportValidity();
      return;
    }
    setShowSuggestions(false);
    onClose?.();
    const destination = searchHref(query, type);
    if (onSearchPage) navigate(destination);
    else window.location.assign(destination);
  }

  function handleKey(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      setShowSuggestions(false);
      onClose?.();
      return;
    }
    if (items.length && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const direction = event.key === "ArrowDown" ? 1 : -1;
      const next = activeIndex < 0 && direction < 0 ? items.length - 1 : (activeIndex + direction + items.length) % items.length;
      setActiveIndex(next);
      document.getElementById(`${listId}-${next}`)?.scrollIntoView?.({ block: "nearest" });
      return;
    }
    if (event.key === "Enter" && active) {
      event.preventDefault();
      openResult(active, activeIndex);
    }
  }

  return (
    <div className="relative">
      <form role="search" aria-label={source === "navbar" ? "Global navigation search" : "Search results query"}
        onSubmit={submitSearch}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setShowSuggestions(false); }}>
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input ref={input} role="combobox" type="text" inputMode="search" enterKeyHint="search" name="q"
              aria-label="Search Uyarcha" aria-autocomplete="list" aria-expanded={expanded}
              aria-controls={expanded ? listId : undefined}
              aria-activedescendant={active ? `${listId}-${activeIndex}` : undefined}
              placeholder={SEARCH_PLACEHOLDER} required minLength={SEARCH_MIN_LENGTH} maxLength={SEARCH_MAX_LENGTH}
              autoFocus={autoFocus} autoComplete="off" spellCheck={false} value={value}
              className="h-11 w-full rounded-lg border border-input bg-card pl-9 pr-10 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              onFocus={() => setShowSuggestions(true)}
              onChange={(event) => {
                if (normalizeSearchQuery(event.target.value) !== query) setDebounced("");
                setValue(event.target.value);
                setActiveIndex(-1);
                setShowSuggestions(true);
                event.currentTarget.setCustomValidity("");
              }}
              onKeyDown={handleKey}
            />
            {value && <button type="button" aria-label="Clear search"
              className="absolute right-1 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
              onClick={() => {
                setValue("");
                setDebounced("");
                setActiveIndex(-1);
                input.current?.setCustomValidity("");
                input.current?.focus();
              }}>
              <X size={17} aria-hidden="true" />
            </button>}
          </div>
          <button type="submit" className="h-11 shrink-0 rounded-lg bg-primary px-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent sm:px-4">
            Search
          </button>
        </div>
        {categories}
        {showSuggestions && eligible && (
          <div className="absolute inset-x-0 top-full z-20 mt-2 overflow-hidden rounded-lg border border-border bg-card shadow-lg">
            {expanded ? (
              <ul id={listId} role="listbox" aria-label="Search suggestions" className="max-h-[min(52dvh,22rem)] overflow-y-auto py-1">
                {items.map((result, index) => (
                  <li id={`${listId}-${index}`} key={searchResultKey(result)} role="option" aria-selected={index === activeIndex}
                    aria-label={`${result.title}, ${RESULT_TYPE_LABELS[result.type]}`}
                    className={`flex cursor-pointer items-center justify-between gap-3 px-3 py-2.5 text-sm ${index === activeIndex ? "bg-accent/15" : "hover:bg-muted"}`}
                    onMouseEnter={() => setActiveIndex(index)}
                    onPointerDown={(event) => event.preventDefault()}
                    onClick={() => openResult(result, index)}>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold"><SearchHighlight text={result.title} query={query} /></span>
                      {result.details.filter(Boolean).length > 0 && (
                        <span className="block truncate text-xs text-muted-foreground">{result.details.filter(Boolean).join(" · ")}</span>
                      )}
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-xs font-semibold text-muted-foreground">
                      {RESULT_TYPE_LABELS[result.type]} <ArrowUpRight size={12} aria-hidden="true" />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p role="status" className="px-3 py-3 text-sm text-muted-foreground">
                {!term || suggestions.isPending ? "Looking for matches…" : suggestions.isError ? "Suggestions are temporarily unavailable." : "No suggestions found."}
              </p>
            )}
          </div>
        )}
      </form>
    </div>
  );
}
