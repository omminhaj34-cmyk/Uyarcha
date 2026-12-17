import Layout from "@/components/Layout";
import ArticleCard from "@/components/ArticleCard";
import Sidebar from "@/components/Sidebar";

import {
  useSearchParams,
  Link,
} from "react-router-dom";

import { categories } from "@/lib/constants";
import ErrorFallback from "@/components/ErrorFallback";

import {
  useState,
  useEffect,
} from "react";

import {
  Search,
  Loader2,
} from "lucide-react";

import {
  usePublishedPosts,
} from "@/hooks/usePosts";

import {
  ArticleListSkeleton,
} from "@/components/ArticleSkeleton";

const Blog = () => {
  const [searchParams, setSearchParams] =
    useSearchParams();

  const categoryFilter =
    searchParams.get("category");

  const tagFilter =
    searchParams.get("tag");

  const initialSearch =
    searchParams.get("search") || "";

  const [searchTerm, setSearchTerm] =
    useState(initialSearch);

  const debouncedSearch = initialSearch;

  // Synchronize search input with URL
  useEffect(() => {
    setSearchTerm(initialSearch);
  }, [initialSearch]);

  // Debounced search
  useEffect(() => {
    if (searchTerm === initialSearch) {
      return;
    }

    const timer = setTimeout(() => {
      setSearchParams(
        (previous) => {
          const next =
            new URLSearchParams(previous);

          if (searchTerm) {
            next.set("search", searchTerm);
          } else {
            next.delete("search");
          }

          return next;
        },
        {
          replace: true,
        },
      );
    }, 300);

    return () => clearTimeout(timer);
  }, [
    initialSearch,
    searchTerm,
    setSearchParams,
  ]);

  // Fetch published articles
  const {
    data,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    isFetching,
    isLoading,
    isError,
    refetch,
  } = usePublishedPosts(
    categoryFilter,
    tagFilter,
    debouncedSearch,
  );

  // Initial loading state
  if (isLoading && !data) {
    return (
      <Layout>
        <div className="container py-8">
          <div className="flex flex-col gap-12">
            <ArticleListSkeleton count={4} />
          </div>
        </div>
      </Layout>
    );
  }

  // Full error screen only when no data exists
  if (isError && !data) {
    return (
      <Layout>
        <ErrorFallback
          message="We couldn't load the blog posts. Check your connection."
          onRetry={() => void refetch()}
        />
      </Layout>
    );
  }

  // Preserve previously loaded articles
  const filtered = data?.pages.flat() || [];

  return (
    <Layout>
      <section className="container py-8">

        {/* Background refresh error */}
        {isError && data && (
          <div
            role="status"
            className="mb-6 flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <p>
              Some articles could not be refreshed.
              Previously loaded articles are shown below.
            </p>

            <button
              onClick={() => void refetch()}
              disabled={isFetching}
              className="font-semibold underline disabled:opacity-50"
            >
              {isFetching
                ? "Refreshing..."
                : "Retry"}
            </button>
          </div>
        )}

        {/* Breadcrumb navigation */}
        <nav className="text-sm text-muted-foreground mb-6">

          <Link
            to="/"
            className="hover:text-accent transition-colors"
          >
            Home
          </Link>

          <span className="mx-2">/</span>

          <span className="text-foreground font-medium">
            Blog Feed
          </span>

        </nav>

        {/* Page heading and search */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 mb-12">

          <div>
            <h1 className="font-display text-4xl font-black text-foreground mb-2">
              {categoryFilter
                ? categoryFilter
                : debouncedSearch
                  ? "Search results"
                  : "The Feed"}
            </h1>

            <p className="text-muted-foreground font-medium">
              Discover stories, thinking, and expertise.
            </p>

            {debouncedSearch && (
              <Link
                className="mt-2 inline-block text-sm font-semibold underline hover:text-accent"
                to={`/notes/?search=${encodeURIComponent(
                  debouncedSearch,
                )}`}
              >
                Search study resources
              </Link>
            )}
          </div>

          {/* Search input */}
          <div className="relative w-full md:max-w-md">

            <Search
              className="absolute left-4 top-1/2 -translate-y-1/2 text-muted-foreground/60"
              size={18}
            />

            <input
              type="text"
              aria-label="Search articles"
              placeholder="Search by title, excerpt or category..."
              value={searchTerm}
              onChange={(event) =>
                setSearchTerm(event.target.value)
              }
              className="w-full pl-12 pr-4 py-3 rounded-2xl border border-border bg-card shadow-sm focus:outline-none focus:ring-2 focus:ring-accent/20 transition-all font-medium"
            />

          </div>
        </div>

        {/* Category filters */}
        <div className="flex flex-wrap gap-2 mb-12 border-b border-border pb-8">

          <Link
            to="/blog/"
            className={`px-5 py-2 text-sm font-bold rounded-full border transition-all ${
              !categoryFilter
                ? "bg-accent text-white border-accent shadow-lg shadow-accent/20"
                : "border-border text-muted-foreground hover:border-accent hover:text-accent"
            }`}
          >
            All Stories
          </Link>

          {categories.map((category) => (
            <Link
              key={category}
              to={`/blog/?category=${encodeURIComponent(
                category,
              )}`}
              className={`px-5 py-2 text-sm font-bold rounded-full border transition-all ${
                categoryFilter?.toLowerCase() ===
                category.toLowerCase()
                  ? "bg-accent text-white border-accent shadow-lg shadow-accent/20"
                  : "border-border text-muted-foreground hover:border-accent hover:text-accent"
              }`}
            >
              {category}
            </Link>
          ))}

        </div>

        {/* Main blog layout */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">

          {/* Article feed */}
          <div className="lg:col-span-2 space-y-12">

            {filtered.length === 0 ? (
              <div className="bg-card border border-border border-dashed rounded-3xl px-4 py-12 sm:p-16 text-center [overflow-wrap:anywhere]">

                <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-muted mb-6 ring-8 ring-muted/20">

                  <Search
                    size={40}
                    className="text-muted-foreground/40"
                  />

                </div>

                <h3 className="text-2xl font-black text-foreground mb-3">
                  {isError
                    ? "Unable to refresh articles"
                    : "No matches found"}
                </h3>

                <p className="text-muted-foreground max-w-sm mx-auto font-medium">
                  {isError
                    ? "Please check your connection and try again."
                    : `We couldn't find any articles matching "${
                        debouncedSearch ||
                        categoryFilter ||
                        tagFilter ||
                        "your criteria"
                      }".`}
                </p>

              </div>
            ) : (
              <div className="space-y-10">

                {/* Article cards */}
                <div className="grid grid-cols-1 gap-10">

                  {filtered.map((article) => (
                    <ArticleCard
                      key={article.id}
                      article={article}
                    />
                  ))}

                </div>

                {/* Load more pagination */}
                {hasNextPage && (
                  <div className="pt-12 text-center">

                    <button
                      onClick={() =>
                        void fetchNextPage()
                      }
                      disabled={isFetching}
                      className="inline-flex items-center justify-center px-12 py-4 bg-foreground text-background font-black rounded-full hover:scale-105 active:scale-95 transition-all shadow-xl shadow-foreground/10 uppercase tracking-widest text-xs disabled:opacity-50"
                    >
                      {isFetchingNextPage ? (
                        <>
                          <Loader2
                            className="mr-2 animate-spin"
                            size={16}
                          />
                          Loading More
                        </>
                      ) : (
                        "Load More Stories"
                      )}
                    </button>

                  </div>
                )}

              </div>
            )}

          </div>

          {/* Sidebar */}
          <div className="space-y-12">
            <Sidebar />
          </div>

        </div>
      </section>
    </Layout>
  );
};

export default Blog;