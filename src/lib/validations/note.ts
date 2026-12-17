import { z } from "zod";

import {
  CMS_SLUG_ERROR,
  isCmsSlug,
} from "@/lib/cmsSlug";

import {
  DRIVE_LINK_ERROR,
  normalizeDriveLink,
} from "@/lib/driveLink";

import { articleText } from "@/lib/sanitize";
import { safeRichText } from "@/lib/safeRichText";
import { SITE_URL } from "@/lib/seo";

export const noteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(
      3,
      "Enter a note title with at least 3 characters."
    )
    .max(200),

  description: z
    .string()
    .trim()
    .min(1, "Enter a short description.")
    .max(600),

  content: z
    .string()
    .transform((content, context) => {
      const result = safeRichText(content);

      if (result.success === false) {
        context.addIssue({
          code: "custom",
          message: result.error,
        });

        return z.NEVER;
      }

      return result.html;
    })
    .refine(
      (html) =>
        articleText(html)
          .replace(/[\u200B-\u200D\uFEFF]/g, "")
          .trim().length > 0,
      "Enter rich text content."
    )
    .refine(
      (html) =>
        new TextEncoder().encode(html).length <=
        120_000,
      "Rich text content must be 120 KB or less."
    ),

  external_url: z
    .string()
    .transform(normalizeDriveLink)
    .refine(Boolean, DRIVE_LINK_ERROR),

  slug: z
    .string()
    .trim()
    .refine(
      (value) => !value || isCmsSlug(value),
      CMS_SLUG_ERROR
    )
    .optional(),

  og_image: z
    .string()
    .trim()
    .max(1024)
    .refine(
      (value) =>
        !value ||
        (
          z.string().url().safeParse(value).success &&
          /^https:\/\/\S+$/.test(value)
        ),
      "Enter a valid HTTPS URL for the Open Graph image."
    )
    .nullish()
    .transform((value) => value || null),

  canonical_url: z
    .string()
    .trim()
    .max(1024)
    .refine(
      (value) =>
        !value ||
        (
          value.startsWith(`${SITE_URL}/`) &&
          !/[?#\s\\]/.test(value)
        ),
      "Enter a Uyarcha URL without a query string or fragment."
    )
    .nullish()
    .transform((value) => value || null),

  tags: z
    .custom(
      (value) =>
        !Array.isArray(value) ||
        value.length <= 25,
      "Use up to 25 tags."
    )
    .pipe(z.array(z.string()))
    .nullish()
    .transform((value) => value ?? []),
});