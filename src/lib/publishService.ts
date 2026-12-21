import { supabase } from "./supabase";
import { DEFAULT_ARTICLE_AUTHOR } from "./siteConfig";
import type { Article } from "@/types/post";
import type {
  TablesInsert,
  TablesUpdate,
} from "@/types/database.generated";

export interface PublishResult {
  success: boolean;
  message?: string;
  data?: any;
}

/* ============================================================
   SLUG UTILITY
============================================================ */

export const slugify = (text: string): string => {
  const clean = (text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  return clean || `post-${Date.now().toString(36)}`;
};

/* ============================================================
   PUBLICATION DATE VALIDATION
============================================================ */

function resolvePublication(
  postData: Partial<Article>,
  previous?: {
    status: string | null;
    publish_date: string | null;
  },
) {
  const status = postData.status || "draft";
  const now = new Date();

  const rawDate = postData.publish_date;

  const date = rawDate
    ? new Date(rawDate)
    : null;

  if (date && !Number.isFinite(date.getTime())) {
    throw new Error("Invalid publication date.");
  }

  if (status === "draft") {
    return {
      status,
      publishDate: date?.toISOString() ?? null,
    };
  }

  if (status === "scheduled") {
    if (!date) {
      throw new Error(
        "Select a scheduled publication date.",
      );
    }

    const existingSchedule =
      previous?.status === "scheduled" &&
      previous.publish_date &&
      new Date(previous.publish_date).getTime() ===
        date.getTime();

    if (date <= now && !existingSchedule) {
      throw new Error(
        "Scheduled publication must be in the future.",
      );
    }

    return {
      status,
      publishDate: date.toISOString(),
    };
  }

  if (date && date > now) {
    throw new Error(
      "Use Scheduled status for future publication.",
    );
  }

  return {
    status: "published" as const,
    publishDate:
      date?.toISOString() ?? now.toISOString(),
  };
}

/* ============================================================
   UNIQUE SLUG GENERATION
============================================================ */

async function findAvailableSlug(
  input: string,
  currentId?: string,
): Promise<string> {
  const baseSlug = slugify(input)
    .slice(0, 120)
    .replace(/-+$/, "");

  for (let counter = 0; counter < 100; counter++) {
    const suffix =
      counter === 0 ? "" : `-${counter}`;

    const candidate =
      baseSlug
        .slice(0, 120 - suffix.length)
        .replace(/-+$/, "") + suffix;

    let query = supabase
      .from("posts")
      .select("id")
      .eq("slug", candidate);

    if (currentId) {
      query = query.neq("id", currentId);
    }

    const { data, error } =
      await query.maybeSingle();

    if (error) {
      throw new Error(
        `Unable to verify article slug: ${error.message}`,
      );
    }

    if (!data) {
      return candidate;
    }
  }

  throw new Error(
    "Unable to generate a unique article slug.",
  );
}

/* ============================================================
   IMAGE COMPRESSION
============================================================ */

const compressImage = async (
  file: File,
): Promise<File> => {
  if (
    file.size < 100000 ||
    file.type === "image/svg+xml" ||
    file.type === "image/gif"
  ) {
    return file;
  }

  return new Promise((resolve) => {
    const reader = new FileReader();

    reader.onload = () => {
      const img = new Image();

      img.onload = () => {
        try {
          const canvas =
            document.createElement("canvas");

          const MAX = 1400;

          let w = img.width;
          let h = img.height;

          if (w > MAX || h > MAX) {
            if (w > h) {
              h = Math.max(
                1,
                Math.round((h * MAX) / w),
              );
              w = MAX;
            } else {
              w = Math.max(
                1,
                Math.round((w * MAX) / h),
              );
              h = MAX;
            }
          }

          canvas.width = w;
          canvas.height = h;

          const ctx = canvas.getContext("2d");

          if (!ctx) {
            resolve(file);
            return;
          }

          ctx.drawImage(img, 0, 0, w, h);

          canvas.toBlob(
            (blob) => {
              if (
                blob &&
                blob.type === "image/webp" &&
                blob.size < file.size
              ) {
                resolve(
                  new File(
                    [blob],
                    `${Date.now()}.webp`,
                    {
                      type: "image/webp",
                    },
                  ),
                );
              } else {
                resolve(file);
              }
            },
            "image/webp",
            0.8,
          );
        } catch {
          resolve(file);
        }
      };

      img.onerror = () => resolve(file);

      img.src = String(reader.result || "");
    };

    reader.onerror = () => resolve(file);
    reader.onabort = () => resolve(file);

    try {
      reader.readAsDataURL(file);
    } catch {
      resolve(file);
    }
  });
};

/* ============================================================
   IMAGE UPLOAD PIPELINE
============================================================ */

const VALID_MIMES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/svg+xml",
];

const MAX_IMAGE_SIZE = 5 * 1024 * 1024;

function validateImage(file: File) {
  if (!VALID_MIMES.includes(file.type)) {
    throw new Error(
      `Invalid file type: ${file.type}. Allowed: JPEG, PNG, WEBP, GIF, SVG.`,
    );
  }

  if (file.size === 0) {
    throw new Error("The image file is empty.");
  }

  if (file.size > MAX_IMAGE_SIZE) {
    throw new Error(
      "Image file size exceeds the 5MB maximum limit.",
    );
  }
}

export const uploadImage = async (
  file: File,
  bucket:
    | "blog-images"
    | "certificate-images"
    | "company-logos" = "blog-images",
): Promise<string> => {
  validateImage(file);

  if (file.type !== "image/svg+xml") {
    const {
      uploadMedia,
      publicMediaUrl,
    } = await import("@/lib/cmsApi");

    const image = await uploadMedia(
      file,
      bucket,
      () => undefined,
    );

    return publicMediaUrl(image);
  }

  // Preserve existing legacy SVG upload compatibility.

  const name = `${crypto.randomUUID()}.svg`;

  let target = supabase.storage.from("Image");

  let result = await target.upload(name, file);

  if (
    result.error?.message?.includes(
      "Bucket not found",
    )
  ) {
    target = supabase.storage.from("images");

    result = await target.upload(name, file);
  }

  if (result.error) {
    throw new Error(result.error.message);
  }

  return target.getPublicUrl(name).data.publicUrl;
};

/* ============================================================
   PUBLISH NEW ARTICLE
============================================================ */

export async function publishPost(
  postData: Partial<Article>,
  imageFile?: File | null,
): Promise<PublishResult> {
  try {
    if (!postData.title?.trim()) {
      throw new Error(
        "Article title is required.",
      );
    }

    if (!postData.content?.trim()) {
      throw new Error(
        "Article content is required.",
      );
    }

    const { status, publishDate } =
      resolvePublication(postData);

    const finalSlug = await findAvailableSlug(
      postData.slug || postData.title,
    );

    let imageUrl = postData.image || "";

    if (imageFile) {
      validateImage(imageFile);

      const optimized =
        await compressImage(imageFile);

      imageUrl = await uploadImage(
        optimized,
        "blog-images",
      );
    }

    const tags = Array.isArray(postData.tags)
      ? postData.tags
          .map((tag) => String(tag).trim())
          .filter(Boolean)
      : [];

    const insertData: TablesInsert<"posts"> = {
      title: postData.title.trim(),

      slug: finalSlug,

      content: postData.content.trim(),

      excerpt: postData.excerpt?.trim() || "",

      image: imageUrl || null,

      category: postData.category || "General",

      tags,

      status,

      featured: Boolean(postData.featured),

      author:
        postData.author?.trim() || DEFAULT_ARTICLE_AUTHOR,

      seo_title:
        postData.seo_title?.trim() || null,

      seo_description:
        postData.seo_description?.trim() || "",

      seo_keywords:
        postData.seo_keywords?.trim() || null,

      views: 0,

      publish_date: publishDate,

      created_at: new Date().toISOString(),
    };

    const { data, error } = await supabase
      .from("posts")
      .insert([insertData])
      .select()
      .single();

    if (error) {
      throw new Error(
        `Database error: ${error.message}`,
      );
    }

    return {
      success: true,

      message:
        status === "draft"
          ? "Draft saved successfully."
          : status === "scheduled"
            ? "Article scheduled successfully."
            : "Article published successfully.",

      data,
    };
  } catch (error) {
    console.error("publishPost error:", error);

    return {
      success: false,

      message:
        error instanceof Error
          ? error.message
          : "Failed to save article.",
    };
  }
}

/* ============================================================
   UPDATE EXISTING ARTICLE
============================================================ */

export async function updateExistingPost(
  id: string,
  postData: Partial<Article>,
  imageFile?: File | null,
): Promise<PublishResult> {
  try {
    if (!id?.trim()) {
      throw new Error(
        "Article ID is required.",
      );
    }

    if (!postData.title?.trim()) {
      throw new Error(
        "Article title is required.",
      );
    }

    if (!postData.content?.trim()) {
      throw new Error(
        "Article content is required.",
      );
    }

    const {
      data: existing,
      error: existingError,
    } = await supabase
      .from("posts")
      .select(
        "id, slug, image, status, publish_date",
      )
      .eq("id", id)
      .single();

    if (existingError || !existing) {
      throw new Error(
        existingError?.message ||
          "Article not found or access denied.",
      );
    }

    const { status, publishDate } =
      resolvePublication(postData, existing);

    const finalSlug = await findAvailableSlug(
      postData.slug ||
        existing.slug ||
        postData.title,
      id,
    );

    let imageUrl =
      postData.image === undefined
        ? existing.image
        : postData.image || null;

    if (imageFile) {
      validateImage(imageFile);

      const optimized =
        await compressImage(imageFile);

      imageUrl = await uploadImage(
        optimized,
        "blog-images",
      );
    }

    const tags = Array.isArray(postData.tags)
      ? postData.tags
          .map((tag) => String(tag).trim())
          .filter(Boolean)
      : [];

    const updateData: TablesUpdate<"posts"> = {
      title: postData.title.trim(),

      slug: finalSlug,

      content: postData.content.trim(),

      excerpt: postData.excerpt?.trim() || "",

      category: postData.category || "General",

      image: imageUrl,

      tags,

      status,

      featured: Boolean(postData.featured),

      author:
        postData.author?.trim() || DEFAULT_ARTICLE_AUTHOR,

      seo_title:
        postData.seo_title?.trim() || null,

      seo_description:
        postData.seo_description?.trim() || "",

      seo_keywords:
        postData.seo_keywords?.trim() || null,

      publish_date: publishDate,
    };

    const { data, error } = await supabase
      .from("posts")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      throw new Error(
        `Database error: ${error.message}`,
      );
    }

    return {
      success: true,

      message: "Article updated successfully.",

      data,
    };
  } catch (error) {
    console.error(
      "updateExistingPost error:",
      error,
    );

    return {
      success: false,

      message:
        error instanceof Error
          ? error.message
          : "Failed to update article.",
    };
  }
}