import { useQuery, useInfiniteQuery } from "@tanstack/react-query";

import {
  getPublishedPosts,
  getFeaturedPosts,
  getTrendingPosts,
  getPostBySlug,
  getRelatedPosts,
  getNextPostCursor,
  type PostCursor,
} from "@/queries/posts";

import {
  featuredPostsKey,
  postKey,
  publishedPostsKey,
  relatedPostsKey,
} from "@/queries/postKeys";

const POST_STALE_TIME = 0;

export const usePublishedPosts = (
  categoryFilter?: string | null,
  tagFilter?: string | null,
  debouncedSearch?: string | null,
) => {
  return useInfiniteQuery({
    queryKey: publishedPostsKey(
      categoryFilter || null,
      tagFilter || null,
      debouncedSearch || null,
    ),

    queryFn: ({ pageParam }) =>
      getPublishedPosts(
        pageParam,
        10,
        categoryFilter,
        tagFilter,
        debouncedSearch,
      ),

    initialPageParam: null as PostCursor | null,
    getNextPageParam: getNextPostCursor,

    staleTime: POST_STALE_TIME,
    gcTime: 1000 * 60 * 15,

    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,

    retry: 2,
  });
};

export const useFeaturedPosts = () => {
  return useQuery({
    queryKey: featuredPostsKey,
    queryFn: getFeaturedPosts,

    staleTime: POST_STALE_TIME,
    gcTime: 1000 * 60 * 30,

    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
};

export const useTrendingPosts = () => {
  return useQuery({
    queryKey: ["trending-posts"],
    queryFn: () => getTrendingPosts(5),

    staleTime: POST_STALE_TIME,
    gcTime: 1000 * 60 * 30,

    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });
};

export const useArticle = (slug: string) => {
  return useQuery({
    queryKey: postKey(slug),
    queryFn: () => getPostBySlug(slug),

    staleTime: POST_STALE_TIME,
    gcTime: 1000 * 60 * 30,

    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,

    enabled: !!slug,
  });
};

export const useRelatedPosts = (
  category: string,
  currentId: string,
) => {
  return useQuery({
    queryKey: relatedPostsKey(category, currentId),
    queryFn: () => getRelatedPosts(category, currentId),

    staleTime: POST_STALE_TIME,
    gcTime: 1000 * 60 * 30,

    refetchOnMount: true,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,

    enabled: !!category && !!currentId,
  });
};