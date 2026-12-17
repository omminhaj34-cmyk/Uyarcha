import { describe, expect, it } from "vitest";

import { normalizeQuillHtml } from
  "../../shared/normalizeQuillHtml";

describe("Quill checklist normalization", () => {
  it("converts checked items", () => {
    const input =
      '<ol><li data-list="checked">' +
      "Learn Python</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☑ Learn Python</li></ul>"
    );
  });

  it("converts unchecked items", () => {
    const input =
      '<ol><li data-list="unchecked">' +
      "Learn JavaScript</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☐ Learn JavaScript</li></ul>"
    );
  });

  it("preserves mixed checklist states", () => {
    const input =
      '<ol><li data-list="checked">Python</li>' +
      '<li data-list="unchecked">React</li></ol>';

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☑ Python</li>" +
      "<li>☐ React</li></ul>"
    );
  });

  it("removes internal Quill UI elements", () => {
    const input =
      '<ol><li data-list="checked">' +
      '<span class="ql-ui" contenteditable="false"></span>' +
      "Python</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☑ Python</li></ul>"
    );
  });

  it("preserves inline formatting", () => {
    const input =
      '<ol><li data-list="checked">' +
      "<strong>Python</strong></li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☑ <strong>Python</strong></li></ul>"
    );
  });

  it("supports nested checklist items", () => {
    const input =
      '<ol><li data-list="checked">AI</li>' +
      '<li data-list="unchecked" class="ql-indent-1">' +
      "Machine Learning</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☑ AI<ul>" +
      "<li>☐ Machine Learning</li>" +
      "</ul></li></ul>"
    );
  });

  it("supports checklists mixed with bullet lists", () => {
    const input =
      '<ol><li data-list="bullet">Programming</li>' +
      '<li data-list="checked">Python</li>' +
      '<li data-list="unchecked">JavaScript</li></ol>';

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>Programming</li>" +
      "<li>☑ Python</li>" +
      "<li>☐ JavaScript</li></ul>"
    );
  });

  it("supports checklists mixed with numbered lists", () => {
    const input =
      '<ol><li data-list="ordered">Introduction</li>' +
      '<li data-list="checked">Python</li></ol>';

    expect(normalizeQuillHtml(input)).toBe(
      "<ol><li>Introduction</li></ol>" +
      "<ul><li>☑ Python</li></ul>"
    );
  });

  it("preserves Malayalam content", () => {
    const input =
      '<ol><li data-list="checked">' +
      "മലയാളം പഠനം</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☑ മലയാളം പഠനം</li></ul>"
    );
  });

  it("preserves links inside checklist items", () => {
    const input =
      '<ol><li data-list="unchecked">' +
      '<a href="https://example.com">Read notes</a>' +
      "</li></ol>";

    expect(normalizeQuillHtml(input)).toBe(
      '<ul><li>☐ <a href="https://example.com">' +
      "Read notes</a></li></ul>"
    );
  });

  it("preserves surrounding paragraphs", () => {
    const input =
      "<p>Learning roadmap</p>" +
      '<ol><li data-list="checked">Python</li></ol>' +
      "<p>Next topic</p>";

    expect(normalizeQuillHtml(input)).toBe(
      "<p>Learning roadmap</p>" +
      "<ul><li>☑ Python</li></ul>" +
      "<p>Next topic</p>"
    );
  });

  it("removes internal checklist attributes", () => {
    const input =
      '<ol><li data-list="checked">Python</li></ol>';

    const result = normalizeQuillHtml(input);

    expect(result).not.toContain("data-list");
  });

  it("handles empty checklist items", () => {
    const input =
      '<ol><li data-list="unchecked"></li></ol>';

    expect(normalizeQuillHtml(input)).toBe(
      "<ul><li>☐ </li></ul>"
    );
  });

  it("does not introduce interactive inputs", () => {
    const input =
      '<ol><li data-list="checked">Python</li></ol>';

    const result = normalizeQuillHtml(input);

    expect(result).not.toContain("<input");
    expect(result).not.toContain("<button");
    expect(result).not.toContain("contenteditable");
  });

  it("preserves existing static checklist content", () => {
    const input =
      "<ul><li>☑ Python</li>" +
      "<li>☐ React</li></ul>";

    expect(normalizeQuillHtml(input)).toBe(input);
  });

  it("produces idempotent checklist output", () => {
    const input =
      '<ol><li data-list="checked">Python</li>' +
      '<li data-list="unchecked">React</li></ol>';

    const result = normalizeQuillHtml(input);

    expect(normalizeQuillHtml(result)).toBe(result);
  });
});