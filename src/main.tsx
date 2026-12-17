import { createRoot, hydrateRoot } from "react-dom/client";
import { hydrate } from "@tanstack/react-query";

import App, { createSiteQueryClient } from "./App.tsx";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { articlePath, directoryPath } from "./lib/seo";
import { loadPage } from "./SiteRoutes";

import {
  postKey,
  featuredPostsKey,
  latestPostsKey,
  homeTrendingKey,
  publishedPostsKey,
} from "./queries/postKeys";

import type { Article } from "./types/post";

import "./index.css";
import { validateEnv } from "./lib/config";

// Environment validation
try {
  validateEnv();
} catch (error) {
  console.error("BOOTSTRAP FAILED:", error);
}

// Global error handling
window.onerror = function (
  msg,
  url,
  lineNo,
  columnNo,
  error,
) {
  console.error("GLOBAL APP ERROR:", {
    msg,
    url,
    lineNo,
    columnNo,
    error,
  });

  return false;
};

window.onunhandledrejection = function (event) {
  console.error(
    "UNHANDLED PROMISE REJECTION:",
    event.reason,
  );
};

// Article page data
interface ArticlePageData {
  version: number;
  path: string;
  post: Article;
}

// Homepage data
interface HomePageData {
  version: number;
  path: string;
  featured: Article[];
  latest: Article[];
  trending: Article[];
}

// Blog page data
interface BlogPageData {
  version: number;
  path: string;

  filters: {
    category: string | null;
    tag: string | null;
    search: string | null;
  };

  posts: Article[];
}

// Validate public article visibility
function isPublicHomePost(
  value: unknown,
): value is Article {
  if (!value || typeof value !== "object") {
    return false;
  }

  const post = value as Article;

  if (
    typeof post.id !== "string" ||
    typeof post.slug !== "string" ||
    typeof post.title !== "string" ||
    !["published", "scheduled"].includes(post.status) ||
    post.deleted === true
  ) {
    return false;
  }

  const publishDate = new Date(
    post.publish_date,
  ).getTime();

  return (
    Number.isFinite(publishDate) &&
    publishDate <= Date.now()
  );
}

// Read embedded article data
function readArticlePageData(
  pathname: string,
): ArticlePageData | undefined {
  const element = document.getElementById(
    "article-page-data",
  );

  if (!element?.textContent) {
    return undefined;
  }

  try {
    const data = JSON.parse(
      element.textContent,
    ) as ArticlePageData;

    if (
      data.version !== 1 ||
      !isPublicHomePost(data.post) ||
      typeof data.post.content !== "string" ||
      data.path !== articlePath(data.post.slug) ||
      data.path !== directoryPath(pathname)
    ) {
      return undefined;
    }

    return data;
  } catch {
    return undefined;
  }
}

// Read embedded homepage data
function readHomePageData(
  pathname: string,
): HomePageData | undefined {
  if (pathname !== "/") {
    return undefined;
  }

  const element = document.getElementById(
    "home-page-data",
  );

  if (!element?.textContent) {
    return undefined;
  }

  try {
    const data = JSON.parse(
      element.textContent,
    ) as HomePageData;

    if (
      data.version !== 1 ||
      data.path !== "/" ||
      !Array.isArray(data.featured) ||
      !Array.isArray(data.latest) ||
      !Array.isArray(data.trending) ||
      data.featured.length > 3 ||
      data.latest.length > 10 ||
      data.trending.length > 4 ||
      !data.featured.every(isPublicHomePost) ||
      !data.latest.every(isPublicHomePost) ||
      !data.trending.every(isPublicHomePost)
    ) {
      return undefined;
    }

    return data;
  } catch {
    return undefined;
  }
}

// Read embedded blog data
function readBlogPageData(
  pathname: string,
  search: string,
): BlogPageData | undefined {
  if (directoryPath(pathname) !== "/blog/") {
    return undefined;
  }

  const element = document.getElementById(
    "blog-page-data",
  );

  if (!element?.textContent) {
    return undefined;
  }

  try {
    const data = JSON.parse(
      element.textContent,
    ) as BlogPageData;

    const params = new URLSearchParams(search);

    const category = params.get("category") || null;
    const tag = params.get("tag") || null;
    const searchTerm = params.get("search") || null;

    if (
      data.version !== 1 ||
      data.path !== "/blog/" ||
      !data.filters ||
      data.filters.category !== category ||
      data.filters.tag !== tag ||
      data.filters.search !== searchTerm ||
      !Array.isArray(data.posts) ||
      data.posts.length > 10 ||
      !data.posts.every(isPublicHomePost)
    ) {
      return undefined;
    }

    return data;
  } catch {
    return undefined;
  }
}

// Application initialization
async function bootstrap() {
  const rootElement = document.getElementById("root");

  if (!rootElement) {
    throw new Error("Root element not found");
  }

  const queryClient = createSiteQueryClient();

  const { pathname, search } = window.location;

  const canHydrate =
    rootElement.dataset.prerenderPath ===
      directoryPath(pathname) &&
    !search;

  const articleData = canHydrate
    ? undefined
    : readArticlePageData(pathname);

  const homeData = canHydrate
    ? undefined
    : readHomePageData(pathname);

  const blogData = canHydrate
    ? undefined
    : readBlogPageData(pathname, search);

  // Initialize article query cache
  if (articleData) {
    queryClient.setQueryData(
      postKey(articleData.post.slug),
      articleData.post,
    );
  }

  // Initialize homepage query cache
  if (homeData) {
    queryClient.setQueryData(
      featuredPostsKey,
      homeData.featured,
    );

    queryClient.setQueryData(
      latestPostsKey,
      homeData.latest,
    );

    queryClient.setQueryData(
      homeTrendingKey,
      homeData.trending,
    );
  }

  // Initialize blog infinite-query cache
  if (blogData) {
    queryClient.setQueryData(
      publishedPostsKey(
        blogData.filters.category,
        blogData.filters.tag,
        blogData.filters.search,
      ),
      {
        pages: [blogData.posts],
        pageParams: [null],
      },
    );
  }

  // Load the appropriate React page
  const page =
    canHydrate ||
    articleData ||
    homeData ||
    blogData
      ? await loadPage(pathname)
      : undefined;

  // Restore static prerender state
  const state = document.getElementById(
    "prerender-state",
  )?.textContent;

  if (canHydrate && state) {
    hydrate(queryClient, JSON.parse(state));
  }

  // Create application
  const app = (
    <ErrorBoundary
      fallback={
        <div className="p-8 text-center font-bold">
          Something went wrong (Global)
        </div>
      }
    >
      <App
        queryClient={queryClient}
        initialPage={page}
      />
    </ErrorBoundary>
  );

  // Hydrate static pages or render dynamic pages
  if (canHydrate) {
    hydrateRoot(rootElement, app);
  } else {
    createRoot(rootElement).render(app);
  }
}

// Start application
bootstrap().catch((error) => {
  console.error(
    "CRITICAL BOOTSTRAP ERROR:",
    error,
  );
});