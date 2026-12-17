import { describe, it, expect } from "vitest";
import { sanitizeHtml } from "../../functions/_shared/sanitizeHtml";

describe("Server-side article HTML sanitizer", () => {
  it("handles empty content", () => {
    expect(sanitizeHtml("")).toBe("");
    expect(sanitizeHtml(null)).toBe("");
    expect(sanitizeHtml(undefined)).toBe("");
  });

  it("preserves headings and paragraphs", () => {
    const html = "<h2>Python Roadmap</h2><p>Learn Python.</p>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("preserves text formatting", () => {
    const html = "<p><strong>Bold</strong> <em>Italic</em></p>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("preserves lists", () => {
    const html = "<ul><li>Python</li><li>JavaScript</li></ul>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("preserves Malayalam content", () => {
    const html = "<p>മലയാളം പഠന കുറിപ്പുകൾ</p>";
    expect(sanitizeHtml(html)).toBe(html);
  });

  it("removes script elements", () => {
    const html = "<p>Hello</p><script>alert(1)</script>";
    expect(sanitizeHtml(html)).toBe("<p>Hello</p>");
  });

  it("removes inline event handlers", () => {
    const result = sanitizeHtml(
      '<p onclick="alert(1)">Hello</p>'
    );

    expect(result).toBe("<p>Hello</p>");
  });

  it("removes JavaScript links", () => {
    const result = sanitizeHtml(
      '<a href="javascript:alert(1)">Click</a>'
    );

    expect(result).not.toContain("href=");
  });

  it("removes encoded JavaScript links", () => {
    const result = sanitizeHtml(
      '<a href="&#106;avascript:alert(1)">Click</a>'
    );

    expect(result).not.toContain("href=");
  });

  it("preserves safe HTTPS links", () => {
    const result = sanitizeHtml(
      '<a href="https://example.com">Website</a>'
    );

    expect(result).toContain('href="https://example.com"');
    expect(result).toContain('rel="noopener noreferrer"');
    expect(result).toContain('target="_blank"');
  });

  it("preserves internal links", () => {
    const result = sanitizeHtml(
      '<a href="/blog/">Blog</a>'
    );

    expect(result).toContain('href="/blog/"');
  });

  it("preserves HTTPS images", () => {
    const result = sanitizeHtml(
      '<img src="https://example.com/image.webp" alt="Cover">'
    );

    expect(result).toContain(
      'src="https://example.com/image.webp"'
    );

    expect(result).toContain('alt="Cover"');
    expect(result).toContain('loading="lazy"');
  });

  it("removes unsafe image URLs", () => {
    expect(
      sanitizeHtml('<img src="javascript:alert(1)">')
    ).toBe("");

    expect(
      sanitizeHtml('<img src="data:image/svg+xml,test">')
    ).toBe("");
  });

  it("removes image event handlers", () => {
    const result = sanitizeHtml(
      '<img src="/image.webp" onerror="alert(1)">'
    );

    expect(result).not.toContain("onerror");
    expect(result).toContain('src="/image.webp"');
  });

  it("removes iframe elements", () => {
    expect(
      sanitizeHtml('<iframe src="https://example.com"></iframe>')
    ).toBe("");
  });

  it("removes SVG and MathML elements", () => {
    expect(
      sanitizeHtml('<svg><circle></circle></svg>')
    ).toBe("");

    expect(
      sanitizeHtml('<math><mi>x</mi></math>')
    ).toBe("");
  });

  it("removes inline styles", () => {
    expect(
      sanitizeHtml('<p style="color:red">Hello</p>')
    ).toBe("<p>Hello</p>");
  });

  it("rejects protocol-relative URLs", () => {
    const result = sanitizeHtml(
      '<a href="//example.com">Website</a>'
    );

    expect(result).not.toContain("href=");
  });

  it("handles malformed HTML", () => {
    expect(sanitizeHtml("<p>Hello")).toBe("<p>Hello</p>");
  });

  it("escapes HTML-like text", () => {
    expect(
      sanitizeHtml("<p>&lt;script&gt;</p>")
    ).toBe("<p>&lt;script&gt;</p>");
  });

  it("removes unsafe attributes", () => {
    const result = sanitizeHtml(
      '<p id="test" class="custom" data-test="1">Hello</p>'
    );

    expect(result).toBe("<p>Hello</p>");
  });

  it("produces stable sanitized output", () => {
    const html =
      '<p onclick="alert(1)">Hello <strong>World</strong></p>';

    const sanitized = sanitizeHtml(html);

    expect(sanitizeHtml(sanitized)).toBe(sanitized);
  });
});
describe("Article HTML resource limits", () => {
  it("rejects excessively large HTML", () => {
    expect(() =>
      sanitizeHtml("a".repeat(500_001))
    ).toThrow("Article HTML size limit exceeded");
  });

  it("rejects excessively nested HTML", () => {
    const html =
      "<span>".repeat(110) +
      "Content" +
      "</span>".repeat(110);

    expect(() =>
      sanitizeHtml(html)
    ).toThrow("Article HTML nesting limit exceeded");
  });
});
