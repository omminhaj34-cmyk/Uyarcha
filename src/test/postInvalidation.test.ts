import {
  describe,
  it,
  expect,
  vi,
  beforeEach,
  afterEach,
} from "vitest";

import {
  QueryClient,
  QueryObserver,
  MutationObserver,
} from "@tanstack/react-query";

import {
  refreshPostLists,
  refreshNoteLists,
  refreshCurriculum,
  refreshCmsOverview,
} from "@/lib/cmsQueryKeys";

import {
  featuredPostsKey,
  latestPostsKey,
  homeTrendingKey,
  recentSidebarPostsKey,
  trendingSidebarPostsKey,
  postKey,
  relatedPostsKey,
  publishedPostsKey,
} from "@/queries/postKeys";

const articleKeys = [
  "cms-dashboard",
  "cms-activity",
  "admin-posts",
  "published-posts",
  "published-posts-infinite",
  "featured-posts",
  "trending-posts",
  "latest-posts-home",
  "trending-posts-home",
  "recent-posts-sidebar",
  "trending-posts-sidebar",
  "post",
  "related-posts",
  "global-search",
  "global-search-suggestions",
];

const article = {
  id: "article-123",
  title: "Python Programming Guide",
  slug: "python-programming-guide",
};

describe("Article cache invalidation", () => {
  let client: QueryClient;

  beforeEach(() => {
    client = new QueryClient({
      defaultOptions: {
        queries: {
          retry: false,
          staleTime: Infinity,
          gcTime: Infinity,
        },
        mutations: {
          retry: false,
        },
      },
    });
  });

  afterEach(() => {
    client.clear();
    vi.restoreAllMocks();
  });

  function seed(key: readonly unknown[]) {
    client.setQueryData(key, article);
  }

  function expectInvalidated(
    key: readonly unknown[]
  ) {
    expect(
      client.getQueryState(key)?.isInvalidated
    ).toBe(true);
  }

  it("invalidates all 15 article cache groups", () => {
    const invalidate = vi.spyOn(
      client,
      "invalidateQueries"
    );

    refreshPostLists(client);

    expect(invalidate).toHaveBeenCalledTimes(15);

    for (const key of articleKeys) {
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: [key],
      });
    }
  });

  it("invalidates the admin article list", () => {
    seed(["admin-posts"]);

    refreshPostLists(client);

    expectInvalidated(["admin-posts"]);
  });

  it("invalidates homepage latest articles", () => {
    seed(latestPostsKey);

    refreshPostLists(client);

    expectInvalidated(latestPostsKey);
  });

  it("invalidates homepage featured articles", () => {
    seed(featuredPostsKey);

    refreshPostLists(client);

    expectInvalidated(featuredPostsKey);
  });

  it("invalidates homepage trending articles", () => {
    seed(homeTrendingKey);

    refreshPostLists(client);

    expectInvalidated(homeTrendingKey);
  });

  it("invalidates all blog filter combinations", () => {
    const keys = [
      publishedPostsKey(null, null, null),
      publishedPostsKey("AI", null, null),
      publishedPostsKey(null, "Python", null),
      publishedPostsKey(null, null, "Python"),
      publishedPostsKey(
        "Programming",
        "Python",
        "Guide"
      ),
    ];

    keys.forEach(seed);

    refreshPostLists(client);

    keys.forEach(expectInvalidated);
  });

  it("invalidates individual article caches", () => {
    const keys = [
      postKey("python-guide"),
      postKey("ai-engineer-roadmap"),
      postKey("machine-learning-guide"),
    ];

    keys.forEach(seed);

    refreshPostLists(client);

    keys.forEach(expectInvalidated);
  });

  it("invalidates related article combinations", () => {
    const keys = [
      relatedPostsKey("AI", "article-1"),
      relatedPostsKey(
        "Programming",
        "article-2"
      ),
    ];

    keys.forEach(seed);

    refreshPostLists(client);

    keys.forEach(expectInvalidated);
  });

  it("invalidates recent and trending sidebar articles", () => {
    seed(recentSidebarPostsKey);
    seed(trendingSidebarPostsKey);

    refreshPostLists(client);

    expectInvalidated(recentSidebarPostsKey);
    expectInvalidated(trendingSidebarPostsKey);
  });

  it("invalidates global search result variants", () => {
    const keys = [
      ["global-search", "Python", "all", 1],
      ["global-search", "Python", "articles", 1],
      ["global-search", "AI", "all", 2],
    ];

    keys.forEach(seed);

    refreshPostLists(client);

    keys.forEach(expectInvalidated);
  });

  it("invalidates global search suggestions", () => {
    const keys = [
      ["global-search-suggestions", "Py"],
      ["global-search-suggestions", "AI"],
    ];

    keys.forEach(seed);

    refreshPostLists(client);

    keys.forEach(expectInvalidated);
  });

  it("invalidates dashboard statistics and activity", () => {
    seed(["cms-dashboard"]);
    seed(["cms-activity"]);

    refreshPostLists(client);

    expectInvalidated(["cms-dashboard"]);
    expectInvalidated(["cms-activity"]);
  });

  it("preserves unrelated cached resources", () => {
    const keys = [
      ["jobs"],
      ["certificates"],
      ["study-options"],
      ["cms-curriculum-options"],
      ["public-note", "test-note"],
    ];

    keys.forEach(seed);

    refreshPostLists(client);

    for (const key of keys) {
      expect(
        client.getQueryState(key)?.isInvalidated
      ).toBe(false);

      expect(client.getQueryData(key))
        .toEqual(article);
    }
  });

  it("retains cached article data during invalidation", () => {
    const key = postKey(article.slug);

    seed(key);

    refreshPostLists(client);

    expectInvalidated(key);

    expect(client.getQueryData(key))
      .toEqual(article);
  });

  it("refetches an active homepage query", async () => {
    const queryFn = vi.fn().mockResolvedValue([
      article,
    ]);

    const observer = new QueryObserver(client, {
      queryKey: latestPostsKey,
      queryFn,
      staleTime: Infinity,
    });

    const unsubscribe = observer.subscribe(
      () => {}
    );

    try {
      await observer.refetch();

      queryFn.mockClear();

      const updatedArticle = {
        ...article,
        title: "Updated Python Guide",
      };

      queryFn.mockResolvedValue([
        updatedArticle,
      ]);

      refreshPostLists(client);

      await vi.waitFor(() => {
        expect(queryFn).toHaveBeenCalledTimes(1);

        expect(
          client.getQueryData(latestPostsKey)
        ).toEqual([updatedArticle]);
      });
    } finally {
      unsubscribe();
    }
  });

  it("marks inactive queries stale without immediately fetching", async () => {
    const queryFn = vi.fn().mockResolvedValue([
      article,
    ]);

    await client.fetchQuery({
      queryKey: latestPostsKey,
      queryFn,
      staleTime: Infinity,
    });

    queryFn.mockClear();

    refreshPostLists(client);

    expectInvalidated(latestPostsKey);

    expect(queryFn).not.toHaveBeenCalled();
  });

  it("fetches updated content when an invalidated query is requested", async () => {
    const key = postKey(article.slug);

    seed(key);

    const updated = {
      ...article,
      title: "Updated Article Content",
    };

    const queryFn = vi.fn().mockResolvedValue(
      updated
    );

    refreshPostLists(client);

    const result = await client.fetchQuery({
      queryKey: key,
      queryFn,
      staleTime: Infinity,
    });

    expect(queryFn).toHaveBeenCalledTimes(1);

    expect(result).toEqual(updated);
  });

  it("supports invalidation after successful mutations", async () => {
    seed(latestPostsKey);

    const mutation = new MutationObserver(client, {
      mutationFn: async () => ({
        success: true,
      }),

      onSuccess: () => {
        refreshPostLists(client);
      },
    });

    await mutation.mutate(undefined);

    expectInvalidated(latestPostsKey);
  });

  it("does not invalidate through onSuccess when a mutation fails", async () => {
    seed(latestPostsKey);

    const mutation = new MutationObserver(client, {
      mutationFn: async () => {
        throw new Error("Save failed");
      },

      onSuccess: () => {
        refreshPostLists(client);
      },
    });

    await expect(
      mutation.mutate(undefined)
    ).rejects.toThrow("Save failed");

    expect(
      client.getQueryState(latestPostsKey)
        ?.isInvalidated
    ).toBe(false);
  });

  it("preserves Notes CMS invalidation", () => {
    const keys = [
      ["cms-notes"],
      ["cms-note", "note-1"],
      ["study-resources"],
      ["public-note", "note-1"],
      ["study-related"],
      ["global-search"],
      ["global-search-suggestions"],
      ["cms-dashboard"],
      ["cms-activity"],
    ];

    keys.forEach(seed);

    refreshNoteLists(client);

    keys.forEach(expectInvalidated);
  });

  it("preserves curriculum cache invalidation", () => {
    const keys = [
      ["cms-curriculum-options"],
      ["cms-academic"],
      ["cms-academic-options"],
      ["cms-subject-curricula"],
      ["study-options"],
      ["study-scope"],
    ];

    keys.forEach(seed);

    refreshCurriculum(client);

    keys.forEach(expectInvalidated);
  });

  it("preserves CMS overview invalidation", () => {
    seed(["cms-dashboard"]);
    seed(["cms-activity"]);

    refreshCmsOverview(client);

    expectInvalidated(["cms-dashboard"]);
    expectInvalidated(["cms-activity"]);
  });
});