import { dehydrate } from "@tanstack/react-query";
import { JSDOM } from "jsdom";
import { renderToString } from "react-dom/server";
import type { HelmetServerState } from "react-helmet-async";
import { StaticRouter } from "react-router-dom";
import { createSiteQueryClient, SiteProviders } from "./App";
import SiteRoutes, { loadPage } from "./SiteRoutes";
import { ErrorBoundary } from "./components/ErrorBoundary";
import Seo from "./components/Seo";
import { configurePrerenderSanitizer } from "./lib/sanitize";
import { preferredArticleSlugs } from "./lib/seo";
import { isInvalid, supabase } from "./lib/supabase";
import { getCertificates } from "./queries/getCertificates";
import { getPublishedJobs } from "./queries/jobs";
import { defaultStudySettings, type StudySettings } from "./lib/study";
import { getStudyOptions, getStudySettings, studySettingsKey } from "./lib/studyApi";
import {
  DEFAULT_ARTICLE_AUTHOR,
  resolveArticleAuthor,
  type AuthorProfile,
} from "./lib/siteConfig";
import { getAuthorById, getAuthorBySlug } from "./queries/authors";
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
import { withArticleByline } from "./queries/posts";
import { PUBLIC_POST_STATUSES, type Article } from "./types/post";

export async function loadPublishedPosts() {
  if (isInvalid) {
    throw new Error("Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY before generating the production pages.");
  }

  const posts: Article[] = [];
  const batchSize = 100;
  const now = new Date().toISOString();

  for (let start = 0; ; start += batchSize) {
    const { data, error } = await withArticleByline((columns) => supabase
      .from("posts")
      .select(columns)
      .in("status", PUBLIC_POST_STATUSES)
      .or("deleted.is.null,deleted.is.false")
      .lte("publish_date", now)
      .order("publish_date", { ascending: false })
      .order("id")
      .range(start, start + batchSize - 1)
      .abortSignal(AbortSignal.timeout(15_000))
      .returns<Article[]>());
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

export async function loadStudyBuildSettings() {
  return getStudySettings().catch(() => defaultStudySettings);
}

export async function createPageRenderer(posts: Article[], settings: StudySettings) {
  const dom = new JSDOM();
  configurePrerenderSanitizer(dom.window);

  const options = { signal: AbortSignal.timeout(15_000), strict: true };
  const [certificates, jobs] = await Promise.all([getCertificates(options), getPublishedJobs(options)]);
  const universities = await getStudyOptions({}, "university").catch(() => null);
  const authorCache = new Map<string, AuthorProfile | null>();
  const defaultAuthor = settings.default_author?.trim() || DEFAULT_ARTICLE_AUTHOR;
  const resolvedDefaultAuthor = await getAuthorBySlug(defaultAuthor, defaultAuthor).catch(() => null);
  if (resolvedDefaultAuthor) {
    authorCache.set(`slug:${resolvedDefaultAuthor.slug}`, resolvedDefaultAuthor);
    if (resolvedDefaultAuthor.id) authorCache.set(`id:${resolvedDefaultAuthor.id}`, resolvedDefaultAuthor);
  }
  const cards = posts.map(({ content, seo_description, seo_title, seo_keywords, canonicalSlug, ...card }) => card);
  const trending = [...cards].sort((first, second) => (second.views || 0) - (first.views || 0));

  return async (pathname: string, post?: Article) => {
    const queryClient = createSiteQueryClient();
    const helmetContext: { helmet?: HelmetServerState } = {};

    queryClient.setQueryData(studySettingsKey, settings);

    if (pathname === "/") {
      queryClient.setQueryData(featuredPostsKey, cards.filter((card) => card.featured).slice(0, 3));
      queryClient.setQueryData(latestPostsKey, cards.slice(0, 12));
      queryClient.setQueryData(homeTrendingKey, trending.slice(0, 8));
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
      let hydratedPost = post;
      if (post.author_id && !post.author_profile) {
        let linked = authorCache.get(`id:${post.author_id}`);
        if (linked === undefined) {
          linked = await getAuthorById(post.author_id).catch(() => null);
          authorCache.set(`id:${post.author_id}`, linked);
        }
        if (linked) hydratedPost = { ...post, author_profile: linked };
      }
      const authorInfo = resolveArticleAuthor(hydratedPost, defaultAuthor);
      if (hydratedPost.author_profile) {
        queryClient.setQueryData(["author-profile", authorInfo.slug, defaultAuthor], hydratedPost.author_profile);
        if (hydratedPost.author_id) {
          queryClient.setQueryData(["author-by-id", hydratedPost.author_id], hydratedPost.author_profile);
        }
      } else {
        let fallbackAuthor = authorCache.get(`slug:${authorInfo.slug}`);
        if (fallbackAuthor === undefined) {
          fallbackAuthor = await getAuthorBySlug(authorInfo.slug, defaultAuthor).catch(() => null);
          authorCache.set(`slug:${authorInfo.slug}`, fallbackAuthor);
        }
        if (fallbackAuthor) {
          queryClient.setQueryData(["author-profile", authorInfo.slug, defaultAuthor], fallbackAuthor);
        }
      }
      const otherPosts = cards.filter((card) => card.id !== hydratedPost.id);
      const related = otherPosts.filter((card) => card.category === hydratedPost.category).slice(0, 3);
      queryClient.setQueryData(postKey(hydratedPost.slug), hydratedPost);
      queryClient.setQueryData(relatedPostsKey(hydratedPost.category, hydratedPost.id), related.length ? related : otherPosts.slice(0, 3));
    }
    if (["/jobs/", "/internship/", "/internships/"].includes(pathname)) {
      queryClient.setQueryData(["public-jobs"], jobs.filter((job) => !job.source_url), { updatedAt: 1 });
    }
    if (pathname === "/certificates/") queryClient.setQueryData(["certificates"], certificates);
    if (pathname === "/notes/") {
      queryClient.setQueryData(studySettingsKey, settings);
      // Publication can change between deployments. The static fallback carries only academic navigation.
      if (universities) queryClient.setQueryData(["study-options", "university", {}], universities);
    }

    const isAdmin = pathname.startsWith("/admin/");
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
