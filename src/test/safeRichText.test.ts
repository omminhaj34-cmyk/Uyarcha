import {
  describe,
  expect,
  it,
} from "vitest";

import { safeRichText } from "../lib/safeRichText";

describe("safeRichText", () => {
  it("handles empty content", () => {
    expect(safeRichText("")).toEqual({
      success: true,
      html: "",
    });
  });

  it("handles null content", () => {
    expect(safeRichText(null)).toEqual({
      success: true,
      html: "",
    });
  });

  it("handles undefined content", () => {
    expect(safeRichText(undefined)).toEqual({
      success: true,
      html: "",
    });
  });

  it("preserves valid HTML", () => {
    expect(
      safeRichText("<p>Hello Uyarcha</p>")
    ).toEqual({
      success: true,
      html: "<p>Hello Uyarcha</p>",
    });
  });

  it("preserves Malayalam content", () => {
    expect(
      safeRichText("<p>മലയാളം</p>")
    ).toEqual({
      success: true,
      html: "<p>മലയാളം</p>",
    });
  });

  it("preserves safe formatting", () => {
    expect(
      safeRichText("<p><strong>Hello</strong></p>")
    ).toEqual({
      success: true,
      html: "<p><strong>Hello</strong></p>",
    });
  });

  it("removes executable script elements", () => {
    const result = safeRichText(
      "<p>Hello</p><script>alert(1)</script>"
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.html).not.toContain("<script");
      expect(result.html).toContain("Hello");
    }
  });

  it("removes unsafe event attributes", () => {
    const result = safeRichText(
      '<p onclick="alert(1)">Hello</p>'
    );

    expect(result.success).toBe(true);

    if (result.success) {
      expect(result.html).not.toContain("onclick");
    }
  });

  it("rejects oversized content safely", () => {
    const result = safeRichText(
      "a".repeat(500_001)
    );

    expect(result.success).toBe(false);

    if (result.success === false) {
  expect(result.error).toContain("too large");
}
  });

  it("rejects excessive nesting safely", () => {
    const content =
      "<div>".repeat(110) +
      "Hello" +
      "</div>".repeat(110);

    const result = safeRichText(content);

    expect(result.success).toBe(false);

    if (result.success === false) {
      expect(result.error).toContain("nested");
    }
  });

  it("does not return raw HTML on failure", () => {
    const content =
      "<script>alert(1)</script>" +
      "a".repeat(500_001);

    const result = safeRichText(content);

    expect(result.success).toBe(false);
    expect(result).not.toHaveProperty("html");
  });

  it("continues processing valid content after failure", () => {
    safeRichText("a".repeat(500_001));

    expect(
      safeRichText("<p>Recovered</p>")
    ).toEqual({
      success: true,
      html: "<p>Recovered</p>",
    });
  });

  it("demotes body <h1> headings to <h2> while keeping inner text intact", () => {
    const result = safeRichText("<h1>Section Title</h1><p>Body text</p>");

    expect(result).toEqual({
      success: true,
      html: "<h2>Section Title</h2><p>Body text</p>",
    });
  });
});