import Layout from "@/components/Layout";
import ArticleCard from "@/components/ArticleCard";
import Sidebar from "@/components/Sidebar";

import {
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import {
  getFeaturedPosts,
  getPublishedPosts,
  getTrendingPosts,
  getNextPostCursor,
  type PostCursor,
} from "@/queries/posts";

import ErrorFallback from "@/components/ErrorFallback";
import { Link } from "react-router-dom";

import {
  TrendingUp,
  ArrowRight,
  Zap,
} from "lucide-react";

import { useEffect } from "react";
import { dedupeHomeSections } from "@/lib/homeFeed";
import { articlePath } from "@/lib/seo";

import {
  featuredPostsKey,
  latestPostsKey,
  homeTrendingKey,
  publishedPostsKey,
} from "@/queries/postKeys";

import {
  ArticleListSkeleton,
} from "@/components/ArticleSkeleton";

const Index = () => {
  const queryClient = useQueryClient();

  // Prefetch blog articles in the background
  useEffect(() => {
    void queryClient.prefetchInfiniteQuery({
      queryKey: publishedPostsKey(null, null, null),
      queryFn: ({ pageParam }) =>
        getPublishedPosts(pageParam, 10),
      initialPageParam: null as PostCursor | null,
      getNextPageParam: getNextPostCursor,
    });
  }, [queryClient]);

  // Featured articles
  const featuredQuery = useQuery({
    queryKey: featuredPostsKey,
    queryFn: getFeaturedPosts,
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: 1,
  });

  // Latest articles
  const latestQuery = useQuery({
    queryKey: latestPostsKey,
    queryFn: () => getPublishedPosts(null, 12),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: 1,
  });

  // Trending articles (separate views-ordered query)
  const trendingQuery = useQuery({
    queryKey: homeTrendingKey,
    queryFn: () => getTrendingPosts(8),
    staleTime: 0,
    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: 1,
  });

  const featuredRaw = featuredQuery.data ?? [];
  const latestRaw = latestQuery.data ?? [];
  const trendingRaw = trendingQuery.data ?? [];
  const {
    featured,
    trending,
    latest,
  } = dedupeHomeSections({
    featured: featuredRaw,
    trending: trendingRaw,
    latest: latestRaw,
  });

  const hasAvailableData =
    featuredQuery.data !== undefined ||
    latestQuery.data !== undefined ||
    trendingQuery.data !== undefined;

  const hasError =
    featuredQuery.isError ||
    latestQuery.isError ||
    trendingQuery.isError;

  const isLoading =
    featuredQuery.isLoading ||
    latestQuery.isLoading ||
    trendingQuery.isLoading;

  const isRefreshing =
    featuredQuery.isFetching ||
    latestQuery.isFetching ||
    trendingQuery.isFetching;

  // Retry all homepage queries
  const retryAll = async () => {
    await Promise.allSettled([
      featuredQuery.refetch(),
      latestQuery.refetch(),
      trendingQuery.refetch(),
    ]);
  };

  // Show loading screen only when no data exists
  if (!hasAvailableData && isLoading) {
    return (
      <Layout>
        <div className="container py-8 space-y-16">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
            <div className="lg:col-span-2">
              <ArticleListSkeleton count={1} />
            </div>

            <div className="space-y-6">
              <ArticleListSkeleton count={2} />
            </div>
          </div>

          <div className="space-y-8">
            <ArticleListSkeleton count={3} />
          </div>
        </div>
      </Layout>
    );
  }

  // Full error screen only when no usable query data exists
  if (!hasAvailableData && hasError) {
    return (
      <Layout>
        <div className="container py-20 text-center">
          <h2 className="text-2xl font-bold text-red-500 mb-4">
            Failed to load content
          </h2>

          <p className="text-muted-foreground mb-8">
            Please check your connection and try again.
          </p>

          <button
            onClick={() => void retryAll()}
            disabled={isRefreshing}
            className="px-6 py-2 bg-accent text-accent-foreground rounded-md disabled:opacity-50"
          >
            {isRefreshing ? "Retrying..." : "Retry"}
          </button>
        </div>
      </Layout>
    );
  }

  const mainFeatured = featured[0];
  const sideFeatured = featured.slice(1, 3);
  const showLatestSection =
    latest.length > 0 || latestQuery.isLoading || latestQuery.isError;
  const hasAnyRenderedArticles =
    featured.length > 0 || trending.length > 0 || latest.length > 0;

  return (
    <Layout>
      <section className="container py-8 space-y-16">

        <h1 className="sr-only">Uyarcha</h1>

        {/* Preserve available articles during network failures */}
        {hasError && hasAvailableData && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900"
          >
            <p>
              Some content could not be refreshed.
              Available articles are shown below.
            </p>

            <button
              onClick={() => void retryAll()}
              disabled={isRefreshing}
              className="font-semibold underline disabled:opacity-50"
            >
              {isRefreshing ? "Refreshing..." : "Retry"}
            </button>
          </div>
        )}

        {/* Featured articles */}
        {mainFeatured && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 items-stretch">

            <div className={sideFeatured.length > 0 ? "lg:col-span-2" : "lg:col-span-3"}>
              <ArticleCard
                article={mainFeatured}
                variant="featured"
              />
            </div>

            {sideFeatured.length > 0 && (
              <div className="space-y-6 flex flex-col justify-between">
                {sideFeatured.map((post) => (
                  <ArticleCard
                    key={post.id}
                    article={post}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {/* Trending articles */}
        {trending.length > 0 && (
          <div className="space-y-8">

            <div className="flex items-center gap-3 text-accent border-b-2 border-accent/10 pb-4">
              <TrendingUp size={24} />

              <h2 className="font-display text-2xl font-bold tracking-tight text-foreground">
                Trending Now
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">

              {trending.map((post, idx) => (
                <div
                  key={post.id}
                  className="relative group flex gap-4 p-4 rounded-2xl hover:bg-muted transition-all"
                >
                  <span className="text-4xl font-black text-muted-foreground/20 group-hover:text-accent/30 transition-colors">
                    0{idx + 1}
                  </span>

                  <div className="flex flex-col gap-1 pr-2">

                    <Link
                      to={articlePath(post.slug)}
                      className="font-bold text-foreground group-hover:text-accent transition-colors leading-snug line-clamp-2"
                    >
                      {post.title}
                    </Link>

                    <span className="text-[10px] font-black uppercase text-muted-foreground/60 tracking-wider">
                      {post.category}
                    </span>

                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Empty site fallback */}
        {!hasAnyRenderedArticles && !isLoading && !hasError && (
          <div className="rounded-xl border border-border bg-card p-10 text-center space-y-4">
            <h2 className="font-display text-2xl font-bold text-foreground">
              No published articles are available yet
            </h2>
            <p className="text-muted-foreground">
              Check back soon or browse the blog archive.
            </p>
            <Link
              to="/blog/"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground"
            >
              Browse Blog
            </Link>
          </div>
        )}

        {/* Latest articles & discovery sidebar */}
        {(showLatestSection || hasAnyRenderedArticles) && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">

            {showLatestSection ? (
              <div className="lg:col-span-2 space-y-8">

                <div className="flex items-center justify-between border-b border-border pb-4">

                  <div className="flex items-center gap-3">

                    <Zap
                      size={20}
                      className="text-orange-500"
                    />

                    <h2 className="font-display text-2xl font-bold text-foreground">
                      Latest Updates
                    </h2>

                  </div>

                  <Link
                    to="/blog/"
                    className="text-xs font-black uppercase tracking-widest text-accent hover:translate-x-1 transition-transform flex items-center gap-2"
                  >
                    Browse All
                    <ArrowRight size={14} />
                  </Link>

                </div>

                {latestQuery.isLoading ? (
                  <ArticleListSkeleton count={3} />
                ) : latest.length === 0 ? (
                  <ErrorFallback
                    message="Unable to refresh the latest articles."
                    onRetry={() => void retryAll()}
                  />
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">

                    {latest.map((article) => (
                      <ArticleCard
                        key={article.id}
                        article={article}
                      />
                    ))}

                  </div>
                )}

                {latest.length > 0 && (
                  <div className="pt-8 text-center">

                    <Link
                      to="/blog/"
                      className="inline-flex items-center justify-center px-10 py-4 bg-foreground text-background font-black rounded-full hover:scale-105 active:scale-95 transition-all shadow-xl shadow-foreground/10 uppercase tracking-widest text-sm"
                    >
                      Load More Articles
                    </Link>

                  </div>
                )}
              </div>
            ) : null}

            {/* Sidebar (categories/tags only on Home so articles never duplicate) */}
            <div className={showLatestSection ? "space-y-12 lg:sticky lg:top-24 h-fit" : "lg:col-span-3"}>
              <Sidebar hideTrending hideRecent />
            </div>

          </div>
        )}
      </section>
    </Layout>
  );
};

export default Index;