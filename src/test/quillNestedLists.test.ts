import { describe, expect, it } from "vitest";

import { normalizeQuillHtml } from
  "../../shared/normalizeQuillHtml";

describe("Quill nested list normalization", () => {
  it("converts nested bullet lists", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "Machine Learning</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>AI<ul><li>Machine Learning</li>" +
      "</ul></li></ul>"
    );
  });

  it("converts nested numbered lists", () => {
    const input =
      '<ol><li data-list="ordered">Python</li>' +
      '<li data-list="ordered" class="ql-indent-1">' +
      "Variables</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ol><li>Python<ol><li>Variables</li>" +
      "</ol></li></ol>"
    );
  });

  it("supports three indentation levels", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "ML</li>" +
      '<li data-list="bullet" class="ql-indent-2">' +
      "Deep Learning</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>AI<ul><li>ML<ul>" +
      "<li>Deep Learning</li>" +
      "</ul></li></ul></li></ul>"
    );
  });

  it("supports mixed nested list types", () => {
    const input =
      '<ol><li data-list="bullet">Programming</li>' +
      '<li data-list="ordered" class="ql-indent-1">' +
      "Python</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>Programming<ol><li>Python</li>" +
      "</ol></li></ul>"
    );
  });

  it("returns to the parent list", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "ML</li>" +
      '<li data-list="bullet">Web Development</li></ol>';

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>AI<ul><li>ML</li></ul></li>" +
      "<li>Web Development</li></ul>"
    );
  });

  it("groups consecutive nested items", () => {
    const input =
      '<ol><li data-list="bullet">Languages</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "Python</li>" +
      '<li data-list="bullet" class="ql-indent-1">' +
      "JavaScript</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>Languages<ul>" +
      "<li>Python</li><li>JavaScript</li>" +
      "</ul></li></ul>"
    );
  });

  it("handles skipped indentation levels", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" class="ql-indent-4">' +
      "ML</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>AI<ul><li>ML</li></ul></li></ul>"
    );
  });

  it("handles an indented first item", () => {
    const input =
      '<ol><li data-list="bullet" class="ql-indent-3">' +
      "Python</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>Python</li></ul>"
    );
  });

  it("preserves inline formatting", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "<strong>Machine Learning</strong></li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>AI<ul><li>" +
      "<strong>Machine Learning</strong>" +
      "</li></ul></li></ul>"
    );
  });

  it("preserves Malayalam nested content", () => {
    const input =
      '<ol><li data-list="bullet">പഠനം</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "മലയാളം</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>പഠനം<ul><li>മലയാളം</li>" +
      "</ul></li></ul>"
    );
  });

  it("removes internal indentation classes", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" class="ql-indent-1">' +
      "ML</li></ol>";

    const result = normalizeQuillHtml(input);

    expect(result).not.toContain("ql-indent");
    expect(result).not.toContain("data-list");
  });

  it("preserves unrelated classes", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="bullet" ' +
      'class="ql-indent-1 custom-class">ML</li></ol>';

    expect(normalizeQuillHtml(input)).toContain(
      'class="custom-class"'
    );
  });

  it("preserves standard nested HTML", () => {
    const input =
      "<ul><li>AI<ul><li>ML</li></ul></li></ul>";

    expect(normalizeQuillHtml(input)).toBe(input);
  });

  it("produces idempotent nested output", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="ordered" class="ql-indent-1">' +
      "ML</li></ol>";

    const result = normalizeQuillHtml(input);

    expect(normalizeQuillHtml(result)).toBe(result);
  });
});