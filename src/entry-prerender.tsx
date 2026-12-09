import { dehydrate } from "@tanstack/react-query";
import { JSDOM } from "jsdom";
import { renderToString } from "react-dom/server";
import type { HelmetServerState } from "react-helmet-async";
import { StaticRouter } from "react-router-dom/server.js";
import { createSiteQueryClient, SiteProviders } from "./App";
import SiteRoutes, { loadPage } from "./SiteRoutes";
import { ErrorBoundary } from "./components/ErrorBoundary";
import Seo from "./components/Seo";
import { configurePrerenderSanitizer } from "./lib/sanitize";
import { preferredArticleSlugs } from "./lib/seo";
import { isInvalid, supabase } from "./lib/supabase";
import { getCertificates } from "./queries/getCertificates";
import { getPublishedJobs } from "./queries/jobs";
import {
  featuredPostsKey,
  homeTrendingKey,
  latestPostsKey,
  postKey,
  publishedPostsKey,
  recentSidebarPostsKey,
  relatedPostsKey,
  trendingSidebarPostsKey,
} from "./queries/postKeys";
import { ARTICLE_PROJECTION } from "./queries/posts";
import type { Article } from "./types/post";

export async function loadPublishedPosts() {
  if (isInvalid) {
    throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before generating the production pages.");
  }

  const posts: Article[] = [];
  const batchSize = 100;
  const now = new Date().toISOString();

  for (let start = 0; ; start += batchSize) {
    const { data, error } = await supabase
      .from("posts")
      .select(ARTICLE_PROJECTION)
      .eq("status", "published")
      .or("deleted.is.null,deleted.is.false")
      .lte("publish_date", now)
      .order("publish_date", { ascending: false })
      .order("id")
      .range(start, start + batchSize - 1)
      .abortSignal(AbortSignal.timeout(15_000))
      .returns<Article[]>();
    if (error) throw new Error(`Could not load published articles: ${error.message}`);
    posts.push(...data);
    if (data.length < batchSize) break;
  }

  const postsBySlug = new Map(posts.map((post) => [post.slug, post]));
  return posts.map((post) => {
    const preferredSlug = preferredArticleSlugs[post.slug];
    const preferred = preferredSlug ? postsBySlug.get(preferredSlug) : undefined;
    return preferred?.title === post.title ? { ...post, canonicalSlug: preferred.slug } : post;
  });
}

export async function createPageRenderer(posts: Article[]) {
  const dom = new JSDOM();
  configurePrerenderSanitizer(dom.window);

  const options = { signal: AbortSignal.timeout(15_000), strict: true };
  const [certificates, jobs] = await Promise.all([getCertificates(options), getPublishedJobs(options)]);
  const cards = posts.map(({ content, seo_description, seo_title, seo_keywords, canonicalSlug, ...card }) => card);
  const trending = [...cards].sort((first, second) => (second.views || 0) - (first.views || 0));

  return async (pathname: string, post?: Article) => {
    const queryClient = createSiteQueryClient();
    const helmetContext: { helmet?: HelmetServerState } = {};

    if (pathname === "/") {
      queryClient.setQueryData(featuredPostsKey, cards.filter((card) => card.featured).slice(0, 3));
      queryClient.setQueryData(latestPostsKey, cards.slice(0, 10));
      queryClient.setQueryData(homeTrendingKey, trending.slice(0, 4));
    }
    if (pathname === "/blog/") {
      queryClient.setQueryData(publishedPostsKey(null, null, null), {
        pages: [cards.slice(0, 10)],
        pageParams: [null],
      });
    }
    if (pathname === "/" || pathname === "/blog/" || post) {
      queryClient.setQueryData(recentSidebarPostsKey, cards);
      queryClient.setQueryData(trendingSidebarPostsKey, trending.slice(0, 5));
    }
    if (post) {
      const otherPosts = cards.filter((card) => card.id !== post.id);
      const related = otherPosts.filter((card) => card.category === post.category).slice(0, 3);
      queryClient.setQueryData(postKey(post.slug), post);
      queryClient.setQueryData(relatedPostsKey(post.category, post.id), related.length ? related : otherPosts.slice(0, 3));
    }
    if (pathname === "/jobs/") queryClient.setQueryData(["public-jobs"], jobs);
    if (pathname === "/certificates/") queryClient.setQueryData(["certificates"], certificates);

    const isAdmin = pathname === "/admin/";
    const page = isAdmin ? undefined : await loadPage(pathname);
    const body = renderToString(
      <ErrorBoundary>
        <SiteProviders queryClient={queryClient} helmetContext={helmetContext}>
          <StaticRouter location={pathname}>
            {isAdmin ? <Seo title="Administration | Uyarcha" noIndex /> : <SiteRoutes initialPage={page} />}
          </StaticRouter>
        </SiteProviders>
      </ErrorBoundary>,
    );
    const { title, meta, link, script } = helmetContext.helmet;
    const state = dehydrate(queryClient);
    queryClient.clear();
    return { body, head: [title, meta, link, script].map((tag) => tag.toString()).join("\n"), state };
  };
}
