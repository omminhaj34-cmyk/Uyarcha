import {
  describe,
  expect,
  it,
} from "vitest";

import { noteSchema } from "@/lib/validations/note";

const validNote = {
  title: "Engineering Study Guide",
  description: "Study material and worked examples",
  content: "<p>Valid study material.</p>",
  external_url:
    "https://drive.google.com/file/d/TestEditorFile/view",
};

function expectInvalidContent(
  content: string,
  expectedMessage: string
) {
  const result = noteSchema.safeParse({
    ...validNote,
    content,
  });

  expect(result.success).toBe(false);

  if (result.success === false) {
    expect(
      result.error.issues.some(
        (issue) =>
          issue.path[0] === "content" &&
          issue.message.includes(expectedMessage)
      )
    ).toBe(true);
  }
}

describe("Notes rich-text resource limits", () => {
  it("accepts valid note content", () => {
    const result = noteSchema.safeParse(validNote);

    expect(result.success).toBe(true);
  });

  it("rejects oversized raw HTML without throwing", () => {
    expectInvalidContent(
      "<p>" + "a".repeat(500_001) + "</p>",
      "too large"
    );
  });

  it("rejects excessive HTML nesting without throwing", () => {
    expectInvalidContent(
      "<div>".repeat(110) +
        "Nested content" +
        "</div>".repeat(110),
      "nested"
    );
  });

  it("preserves the existing 120 KB content limit", () => {
    expectInvalidContent(
      "<p>" + "a".repeat(120_001) + "</p>",
      "120 KB"
    );
  });

  it("accepts content at the 120000 byte boundary", () => {
    const content =
      "<p>" + "a".repeat(119_993) + "</p>";

    expect(
      new TextEncoder().encode(content).length
    ).toBe(120_000);

    const result = noteSchema.safeParse({
      ...validNote,
      content,
    });

    expect(result.success).toBe(true);
  });

  it("rejects content one byte above the limit", () => {
    expectInvalidContent(
      "<p>" + "a".repeat(119_994) + "</p>",
      "120 KB"
    );
  });

  it("measures multilingual content in UTF-8 bytes", () => {
    const content =
      "<p>" + "മ".repeat(40_001) + "</p>";

    expect(content.length).toBeLessThan(120_000);

    expect(
      new TextEncoder().encode(content).length
    ).toBeGreaterThan(120_000);

    expectInvalidContent(content, "120 KB");
  });

  it("preserves valid Malayalam content", () => {
    const content =
      "<p>മലയാളം പഠന കുറിപ്പുകൾ.</p>";

    const result = noteSchema.safeParse({
      ...validNote,
      content,
    });

    expect(result.success).toBe(true);

    if (result.success === true) {
      expect(result.data.content).toBe(content);
    }
  });

  it("removes executable scripts", () => {
    const result = noteSchema.safeParse({
      ...validNote,
      content:
        "<p>Safe study material.</p>" +
        "<script>alert(1)</script>",
    });

    expect(result.success).toBe(true);

    if (result.success === true) {
      expect(result.data.content).toBe(
        "<p>Safe study material.</p>"
      );
    }
  });

  it("removes unsafe event attributes", () => {
    const result = noteSchema.safeParse({
      ...validNote,
      content:
        '<p onclick="alert(1)">Safe material.</p>',
    });

    expect(result.success).toBe(true);

    if (result.success === true) {
      expect(result.data.content).not.toContain(
        "onclick"
      );
    }
  });

  it("rejects empty rich text", () => {
    expectInvalidContent(
      "<p><br></p>",
      "Enter rich text content"
    );
  });

  it("rejects script-only content", () => {
    expectInvalidContent(
      "<script>alert(1)</script>",
      "Enter rich text content"
    );
  });

  it("rejects oversized content even when markup would be removed", () => {
    expectInvalidContent(
      "<script>" +
        "a".repeat(500_001) +
        "</script>",
      "too large"
    );
  });

  it("accepts valid content after a validation failure", () => {
    expectInvalidContent(
      "a".repeat(500_001),
      "too large"
    );

    const result = noteSchema.safeParse(validNote);

    expect(result.success).toBe(true);
  });

  it("preserves safe rich-text formatting", () => {
    const content =
      "<h2>Module One</h2>" +
      "<p><strong>Important concept</strong></p>" +
      "<ul><li>First topic</li></ul>";

    const result = noteSchema.safeParse({
      ...validNote,
      content,
    });

    expect(result.success).toBe(true);

    if (result.success === true) {
      expect(result.data.content).toBe(content);
    }
  });
});