import { supabase } from "./supabase";
import type { Article } from "@/types/post";
import type { TablesInsert, TablesUpdate } from "@/types/database.generated";

export interface PublishResult {
  success: boolean;
  message?: string;
  data?: any;
}

/* ======================
SLUG UTILITY
====================== */

export const slugify = (text: string): string => {
  const clean = (text || "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return clean || `post-${Date.now().toString(36)}`;
};

/* ======================
IMAGE COMPRESSION
====================== */

const compressImage = async (file: File): Promise<File> => {
  return new Promise((resolve) => {
    // If under 100KB, no compression needed
    if (file.size < 100000) {
      resolve(file);
      return;
    }

    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (e) => {
      const img = new Image();
      img.src = e.target?.result as string;

      img.onload = () => {
        const canvas = document.createElement("canvas");
        const MAX = 1400;

        let w = img.width;
        let h = img.height;

        if (w > MAX || h > MAX) {
          if (w > h) {
            h = Math.round((h * MAX) / w);
            w = MAX;
          } else {
            w = Math.round((w * MAX) / h);
            h = MAX;
          }
        }

        canvas.width = w;
        canvas.height = h;

        const ctx = canvas.getContext("2d");
        ctx?.drawImage(img, 0, 0, w, h);

        canvas.toBlob(
          (blob) => {
            if (blob && blob.size < file.size) {
              resolve(new File([blob], `${Date.now()}.webp`, { type: "image/webp" }));
            } else {
              resolve(file);
            }
          },
          "image/webp",
          0.8
        );
      };

      img.onerror = () => resolve(file);
    };

    reader.onerror = () => resolve(file);
  });
};

/* ======================
IMAGE UPLOAD PIPELINE
====================== */

const VALID_MIMES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/svg+xml"];

export const uploadImage = async (file: File, bucket: "blog-images" | "certificate-images" | "company-logos" = "blog-images"): Promise<string> => {
  if (!VALID_MIMES.includes(file.type)) {
    throw new Error(`Invalid file type: ${file.type}. Allowed: JPEG, PNG, WEBP, GIF, SVG.`);
  }

  // 5MB limit check matching Supabase Storage bucket policy
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Image file size exceeds the 5MB maximum limit.");
  }

  if (file.type !== "image/svg+xml") {
    const { uploadMedia, publicMediaUrl } = await import("@/lib/cmsApi");
    const image = await uploadMedia(file, bucket, () => undefined);
    return publicMediaUrl(image);
  }

  // Legacy SVG uploads continue to use the existing image bucket.
  const name = `${crypto.randomUUID()}.svg`;
  let target = supabase.storage.from("Image");
  let result = await target.upload(name, file);
  if (result.error?.message?.includes("Bucket not found")) {
    target = supabase.storage.from("images");
    result = await target.upload(name, file);
  }
  if (result.error) throw result.error;
  return target.getPublicUrl(name).data.publicUrl;
};

/* ======================
PUBLISH POST
====================== */

export async function publishPost(
  postData: Partial<Article>,
  imageFile?: File | null
): Promise<PublishResult> {
  try {
    if (!postData.title?.trim()) {
      throw new Error("Article title is required.");
    }

    if (!postData.content?.trim()) {
      throw new Error("Article content is required.");
    }

    /* IMAGE HANDLING */
    let imageUrl = postData.image || "";
    if (imageFile) {
      const optimized = await compressImage(imageFile);
      imageUrl = await uploadImage(optimized);
    }

    /* SLUG GENERATION & UNIQUENESS CHECK */
    const baseSlug = slugify(postData.slug || postData.title || "article");
    let finalSlug = baseSlug;
    let counter = 1;

    while (true) {
      const { data, error } = await supabase
        .from("posts")
        .select("id")
        .eq("slug", finalSlug)
        .maybeSingle();

      if (error) {
        console.warn("Slug uniqueness check warning:", error);
        break;
      }

      if (!data) break; // Slug is unique
      finalSlug = `${baseSlug}-${counter++}`;
    }

    /* STATUS & PUBLISH DATE */
    const status = postData.status || "published";
    const nowIso = new Date().toISOString();
    const formattedPublishDate = postData.publish_date instanceof Date
      ? postData.publish_date.toISOString()
      : postData.publish_date;
    
    let publishDate: string | null = null;
    if (status === "published") {
      publishDate = formattedPublishDate || nowIso;
    } else if (status === "scheduled") {
      publishDate = formattedPublishDate || nowIso;
    } else {
      // draft
      publishDate = formattedPublishDate || null;
    }

    /* TAGS */
    const tags = Array.isArray(postData.tags)
      ? postData.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];

    /* ASSEMBLE INSERT PAYLOAD */
    const insertData: TablesInsert<"posts"> = {
      title: postData.title.trim(),
      slug: finalSlug,
      content: postData.content.trim(),
      excerpt: postData.excerpt?.trim() || "",
      image: imageUrl || null,
      category: postData.category || "General",
      tags: tags,
      status: status,
      featured: Boolean(postData.featured),
      author: postData.author || "Admin",
      seo_title: postData.seo_title?.trim() || null,
      seo_description: postData.seo_description?.trim() || "",
      seo_keywords: postData.seo_keywords?.trim() || null,
      views: 0,
      publish_date: publishDate,
      created_at: nowIso,
    };

    const { data, error } = await supabase
      .from("posts")
      .insert([insertData])
      .select()
      .single();

    if (error) {
      console.error("Supabase post insert failed:", error);
      throw new Error(`Database error: ${error.message} (Code: ${error.code || "UNKNOWN"})`);
    }

    return {
      success: true,
      message: "Post published successfully",
      data,
    };
  } catch (err: any) {
    console.error("publishPost error:", err);
    return {
      success: false,
      message: err.message || "Failed to publish post.",
    };
  }
}

/* ======================
UPDATE POST
====================== */

export async function updateExistingPost(
  id: string,
  postData: Partial<Article>,
  imageFile?: File | null
): Promise<PublishResult> {
  try {
    if (!id) {
      throw new Error("Post ID is required for update.");
    }

    let imageUrl = postData.image || "";

    /* IMAGE HANDLING */
    if (imageFile) {
      const optimized = await compressImage(imageFile);
      imageUrl = await uploadImage(optimized);
    }

    /* SLUG UNIQUENESS (excluding current post) */
    let finalSlug = slugify(postData.slug || postData.title || "article");
    let counter = 1;
    let testSlug = finalSlug;

    while (true) {
      const { data, error } = await supabase
        .from("posts")
        .select("id")
        .eq("slug", testSlug)
        .neq("id", id)
        .maybeSingle();

      if (error || !data) {
        finalSlug = testSlug;
        break;
      }
      testSlug = `${finalSlug}-${counter++}`;
    }

    const status = postData.status || "published";
    const nowIso = new Date().toISOString();
    const formattedPublishDate = postData.publish_date instanceof Date
      ? postData.publish_date.toISOString()
      : postData.publish_date;

    let publishDate: string | null = null;
    if (status === "published") {
      publishDate = formattedPublishDate || nowIso;
    } else if (status === "scheduled") {
      publishDate = formattedPublishDate || nowIso;
    } else {
      publishDate = formattedPublishDate || null;
    }

    const tags = Array.isArray(postData.tags)
      ? postData.tags.map((t) => String(t).trim()).filter(Boolean)
      : [];

    const updateData: TablesUpdate<"posts"> = {
      title: postData.title?.trim(),
      slug: finalSlug,
      content: postData.content?.trim(),
      excerpt: postData.excerpt?.trim() ?? "",
      category: postData.category,
      tags: tags,
      status: status,
      featured: Boolean(postData.featured),
      author: postData.author || "Admin",
      seo_title: postData.seo_title?.trim() || null,
      seo_description: postData.seo_description?.trim() || "",
      seo_keywords: postData.seo_keywords?.trim() || null,
      publish_date: publishDate,
    };

    if (imageUrl) {
      updateData.image = imageUrl;
    }

    const { data, error } = await supabase
      .from("posts")
      .update(updateData)
      .eq("id", id)
      .select()
      .single();

    if (error) {
      console.error("Supabase post update failed:", error);
      throw new Error(`Database error: ${error.message} (Code: ${error.code || "UNKNOWN"})`);
    }

    return {
      success: true,
      message: "Post updated successfully",
      data,
    };
  } catch (err: any) {
    console.error("updateExistingPost error:", err);
    return {
      success: false,
      message: err.message || "Failed to update post.",
    };
  }
}
