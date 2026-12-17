import { describe, it, expect } from "vitest";
import { normalizeQuillHtml } from "../../shared/normalizeQuillHtml";

describe("Quill HTML normalization", () => {
  it("handles empty content", () => {
    expect(normalizeQuillHtml("")).toBe("");
    expect(normalizeQuillHtml(null)).toBe("");
    expect(normalizeQuillHtml(undefined)).toBe("");
  });

  it("preserves paragraphs", () => {
    const html = "<p>Artificial Intelligence</p>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves headings", () => {
    const html = "<h2>Python Roadmap</h2>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves inline formatting", () => {
    const html =
      "<p><strong>Python</strong> <em>Programming</em></p>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves Malayalam content", () => {
    const html = "<p>മലയാളം ഉള്ളടക്ക പരിശോധന</p>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves existing unordered lists", () => {
    const html =
      "<ul><li>Python</li><li>JavaScript</li></ul>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves existing ordered lists", () => {
    const html =
      "<ol><li>Python</li><li>JavaScript</li></ol>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("converts Quill bullet lists", () => {
    const html =
      '<ol><li data-list="bullet">Python</li>' +
      '<li data-list="bullet">JavaScript</li></ol>';

    expect(normalizeQuillHtml(html)).toBe(
      "<ul><li>Python</li><li>JavaScript</li></ul>"
    );
  });

  it("converts Quill numbered lists", () => {
    const html =
      '<ol><li data-list="ordered">Python</li>' +
      '<li data-list="ordered">JavaScript</li></ol>';

    expect(normalizeQuillHtml(html)).toBe(
      "<ol><li>Python</li><li>JavaScript</li></ol>"
    );
  });

  it("removes empty Quill UI spans", () => {
    const html =
      '<ol><li data-list="bullet">' +
      '<span class="ql-ui" contenteditable="false"></span>' +
      "Artificial Intelligence</li></ol>";

    expect(normalizeQuillHtml(html)).toBe(
      "<ul><li>Artificial Intelligence</li></ul>"
    );
  });

  it("separates mixed list types", () => {
    const html =
      '<ol><li data-list="bullet">Python</li>' +
      '<li data-list="ordered">JavaScript</li>' +
      '<li data-list="bullet">SQL</li></ol>';

    expect(normalizeQuillHtml(html)).toBe(
      "<ul><li>Python</li></ul>" +
      "<ol><li>JavaScript</li></ol>" +
      "<ul><li>SQL</li></ul>"
    );
  });

  it("groups consecutive items of the same type", () => {
    const html =
      '<ol><li data-list="bullet">Python</li>' +
      '<li data-list="bullet">SQL</li>' +
      '<li data-list="ordered">JavaScript</li>' +
      '<li data-list="ordered">React</li></ol>';

    expect(normalizeQuillHtml(html)).toBe(
      "<ul><li>Python</li><li>SQL</li></ul>" +
      "<ol><li>JavaScript</li><li>React</li></ol>"
    );
  });

  it("preserves standard nested lists", () => {
    const html =
      "<ul><li>Programming" +
      "<ol><li>Python</li><li>JavaScript</li></ol>" +
      "</li></ul>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves formatting inside list items", () => {
    const html =
      '<ol><li data-list="bullet">' +
      "<strong>Python</strong></li></ol>";

    expect(normalizeQuillHtml(html)).toBe(
      "<ul><li><strong>Python</strong></li></ul>"
    );
  });

  it("preserves surrounding paragraphs", () => {
    const html =
      "<p>Introduction</p>" +
      '<ol><li data-list="bullet">Python</li></ol>' +
      "<p>Conclusion</p>";

    expect(normalizeQuillHtml(html)).toBe(
      "<p>Introduction</p>" +
      "<ul><li>Python</li></ul>" +
      "<p>Conclusion</p>"
    );
  });

  it("preserves nonempty spans", () => {
    const html = "<p><span>Important text</span></p>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves existing code blocks", () => {
    const html =
      "<pre><code>print('Hello')</code></pre>";

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("preserves links", () => {
    const html =
      '<p><a href="https://example.com">Website</a></p>';

    expect(normalizeQuillHtml(html)).toBe(html);
  });

  it("produces stable normalized output", () => {
    const html =
      '<ol><li data-list="bullet">' +
      '<span class="ql-ui" contenteditable="false"></span>' +
      "Python</li></ol>";

    const normalized = normalizeQuillHtml(html);

    expect(normalizeQuillHtml(normalized)).toBe(
      normalized
    );
  });

  it("handles malformed HTML", () => {
    expect(normalizeQuillHtml("<p>Hello")).toBe(
      "<p>Hello</p>"
    );
  });

  it("rejects excessively large HTML", () => {
    expect(() =>
      normalizeQuillHtml("a".repeat(500_001))
    ).toThrow("Article HTML size limit exceeded");
  });

  it("rejects excessively nested HTML", () => {
    const html =
      "<span>".repeat(110) +
      "Content" +
      "</span>".repeat(110);

    expect(() =>
      normalizeQuillHtml(html)
    ).toThrow("Article HTML nesting limit exceeded");
  });
});