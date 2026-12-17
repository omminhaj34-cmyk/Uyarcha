import {
  useQuery,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";

import { getAllAdminPosts } from "@/queries/adminPosts";

import {
  publishPost,
  updateExistingPost,
  deletePost,
} from "@/mutations/posts";

import { isOnline } from "@/lib/config";
import { refreshPostLists } from "@/lib/cmsQueryKeys";
import { toast } from "sonner";
import type { Article } from "@/types/post";

interface SavePostInput {
  data: Partial<Article>;
  imageFile: File | null;
  postId?: string;
}

/* ADMIN ARTICLE QUERY */

export const useAdminPosts = (
  isLoggedIn: boolean,
) => {
  return useQuery<Partial<Article>[]>({
    queryKey: ["admin-posts"],
    queryFn: getAllAdminPosts,
    enabled: isLoggedIn,
    staleTime: 0,
    gcTime: 1000 * 60 * 15,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    retry: 1,
  });
};

/* DELETE ARTICLE */

export const useDeletePost = () => {
  const queryClient = useQueryClient();

  return useMutation<void, Error, string>({
    retry: false,

    mutationFn: async (id) => {
      if (!id?.trim()) {
        throw new Error("Article ID is required.");
      }

      if (!isOnline()) {
        throw new Error(
          "Network offline. Check your internet connection.",
        );
      }

      await deletePost(id);
    },

    onSuccess: () => {
      refreshPostLists(queryClient);

      toast.success(
        "Article permanently deleted.",
      );
    },

    onError: (error) => {
      toast.error("Deletion failed", {
        description: error.message,
      });
    },
  });
};

/* CREATE OR UPDATE ARTICLE */

export const useSavePost = (
  editingPost: Partial<Article> | null,
  closeModal: () => void,
) => {
  const queryClient = useQueryClient();

  return useMutation({
    retry: false,

    mutationFn: async ({
      data,
      imageFile,
      postId,
    }: SavePostInput) => {
      if (!isOnline()) {
        throw new Error(
          "Network offline. Please check your internet connection.",
        );
      }

      const targetId =
        postId ?? editingPost?.id;

      const result = targetId
        ? await updateExistingPost(
            targetId,
            data,
            imageFile,
          )
        : await publishPost(
            data,
            imageFile,
          );

      if (!result.success) {
        throw new Error(
          result.message ||
            "Failed to save article.",
        );
      }

      return result;
    },

    onSuccess: (result) => {
      refreshPostLists(queryClient);

      toast.success(
        result.message ||
          "Article saved successfully.",
      );

      closeModal();
    },

    onError: (error: Error) => {
      console.error(
        "Article save failed:",
        error,
      );

      toast.error("Article save failed", {
        description: error.message,
      });
    },
  });
};