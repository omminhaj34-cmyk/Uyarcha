import { describe, expect, it } from "vitest";
import { sanitizeArticleContent } from "../lib/sanitize";
import { sanitizeHtml } from "../../functions/_shared/sanitizeHtml";

const sanitizers = [
  {
    name: "Client sanitizer",
    sanitize: sanitizeArticleContent,
  },
  {
    name: "Server sanitizer",
    sanitize: sanitizeHtml,
  },
];

describe.each(sanitizers)("$name security", ({ sanitize }) => {
  it("converts Quill bullet lists", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">Python</li></ol>'
    );

    expect(result).toContain("<ul><li>Python</li></ul>");
    expect(result).not.toContain("data-list");
  });

  it("converts Quill numbered lists", () => {
    const result = sanitize(
      '<ol><li data-list="ordered">Python</li></ol>'
    );

    expect(result).toContain("<ol><li>Python</li></ol>");
  });

  it("removes Quill UI elements", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<span class="ql-ui" contenteditable="false"></span>' +
      "Python</li></ol>"
    );

    expect(result).not.toContain("ql-ui");
    expect(result).not.toContain("contenteditable");
    expect(result).toContain("Python");
  });

  it("removes scripts inside normalized lists", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      "<script>alert(1)</script>Python</li></ol>"
    );

    expect(result).not.toContain("<script");
    expect(result).not.toContain("alert(1)");
    expect(result).toContain("Python");
  });

  it("removes event handlers from list items", () => {
    const result = sanitize(
      '<ol><li data-list="bullet" onclick="alert(1)">' +
      "Python</li></ol>"
    );

    expect(result).not.toContain("onclick");
    expect(result).toContain("Python");
  });

  it("removes unsafe image event handlers", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<img src="https://example.com/image.png" ' +
      'onerror="alert(1)"></li></ol>'
    );

    expect(result).not.toContain("onerror");
  });

  it("removes JavaScript link URLs", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<a href="javascript:alert(1)">Link</a>' +
      "</li></ol>"
    );

    expect(result).not.toContain("javascript:");
    expect(result).toContain("Link");
  });

  it("removes encoded JavaScript URLs", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<a href="java&#x73;cript:alert(1)">Link</a>' +
      "</li></ol>"
    );

    expect(result).not.toContain("javascript:");
    expect(result).toContain("Link");
  });

  it("removes unsafe SVG elements", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<svg onload="alert(1)"></svg>Python' +
      "</li></ol>"
    );

    expect(result).not.toContain("<svg");
    expect(result).not.toContain("onload");
    expect(result).toContain("Python");
  });

  it("removes iframe elements", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<iframe src="https://example.com"></iframe>' +
      "Python</li></ol>"
    );

    expect(result).not.toContain("<iframe");
    expect(result).toContain("Python");
  });

  it("preserves safe hyperlinks", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      '<a href="https://example.com">Website</a>' +
      "</li></ol>"
    );

    expect(result).toContain('href="https://example.com"');
    expect(result).toContain("noopener");
    expect(result).toContain("noreferrer");
  });

  it("preserves Malayalam content", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">' +
      "മലയാളം ഉള്ളടക്ക പരിശോധന</li></ol>"
    );

    expect(result).toContain("മലയാളം ഉള്ളടക്ക പരിശോധന");
    expect(result).toContain("<ul>");
  });

  it("preserves mixed list formatting", () => {
    const result = sanitize(
      '<ol><li data-list="bullet">Python</li>' +
      '<li data-list="ordered">JavaScript</li></ol>'
    );

    expect(result).toContain("<ul><li>Python</li></ul>");
    expect(result).toContain("<ol><li>JavaScript</li></ol>");
  });

  it("produces stable sanitized output", () => {
    const input =
      '<ol><li data-list="bullet">' +
      "<strong>Python</strong></li></ol>";

    const result = sanitize(input);

    expect(sanitize(result)).toBe(result);
  });
});