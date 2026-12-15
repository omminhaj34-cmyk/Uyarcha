import { describe, expect, it } from "vitest";
import { noteSchema } from "@/lib/validations/note";
import { postSchema } from "@/lib/validations/post";

describe("editor tag limits", () => {
  it("checks the note tag count before validating the entries", () => {
    const result = noteSchema.shape.tags.safeParse(Array.from({ length: 26 }, () => null));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toEqual(["Use up to 25 tags."]);
    }
    expect(noteSchema.shape.tags.parse(null)).toEqual([]);
  });

  it("checks the post tag count before validating the entries", () => {
    const result = postSchema.shape.tags.safeParse(Array.from({ length: 21 }, () => null));

    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.map((issue) => issue.message)).toEqual(["Maximum 20 tags permitted"]);
    }
    expect(postSchema.shape.tags.parse([" technology "])).toEqual(["technology"]);
  });
});

it("preserves article editor messages for missing required fields", () => {
  const result = postSchema.safeParse({});

  expect(result.success).toBe(false);
  if (!result.success) {
    expect(result.error.issues.map((issue) => issue.message)).toEqual([
      "Title is required",
      "Slug is required",
      "Category is required",
      "Content is required",
    ]);
  }
});
