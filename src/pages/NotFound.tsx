import { useContext, useEffect } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { Link, useLocation } from "react-router-dom";
import ArticleCard from "@/components/ArticleCard";
import Layout from "@/components/Layout";
import Seo from "@/components/Seo";
import { usePublishedPosts } from "@/hooks/usePosts";

function LatestArticlesFallback() {
  const { data, isLoading } = usePublishedPosts();
  const latestPosts = (data?.pages?.[0] ?? []).slice(0, 3);

  if (isLoading || latestPosts.length === 0) return null;

  return (
    <section aria-labelledby="not-found-latest-heading" className="mt-14 pt-10 border-t border-border">
      <div className="flex items-center justify-between gap-4 mb-6">
        <h2 id="not-found-latest-heading" className="font-display text-2xl font-bold text-foreground">
          Latest Articles
        </h2>
        <Link
          to="/blog/"
          className="text-sm font-semibold text-accent hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-sm"
        >
          View all articles
        </Link>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {latestPosts.map((post) => (
          <ArticleCard key={post.id} article={post} />
        ))}
      </div>
    </section>
  );
}

const NotFound = () => {
  const location = useLocation();
  const hasQueryClient = Boolean(useContext(QueryClientContext));

  useEffect(() => {
    console.error("404 Error: User attempted to access non-existent route:", location.pathname);
  }, [location.pathname]);

  return (
    <Layout>
      <Seo
        title="Page not found | Uyarcha"
        description="The page you requested could not be found on Uyarcha."
        noIndex
      />
      <div className="container max-w-5xl py-16 md:py-24">
        <div className="max-w-2xl space-y-5">
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">404</p>
          <h1 className="font-display text-4xl md:text-5xl font-bold tracking-tight text-foreground">
            Page not found
          </h1>
          <p className="text-lg text-muted-foreground leading-relaxed">
            The page you requested could not be found or may have moved. Explore our latest articles, technology jobs, or return to the homepage.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              to="/"
              className="inline-flex items-center justify-center rounded-lg bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary/90 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Back to Home
            </Link>
            <Link
              to="/blog/"
              className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Browse Blog
            </Link>
            <Link
              to="/jobs/"
              reloadDocument
              className="inline-flex items-center justify-center rounded-lg border border-border bg-card px-5 py-2.5 text-sm font-semibold text-foreground hover:bg-secondary hover:text-accent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
            >
              Explore Jobs
            </Link>
          </div>
        </div>
        {hasQueryClient && <LatestArticlesFallback />}
      </div>
    </Layout>
  );
};

export default NotFound;
