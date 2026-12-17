import { describe, expect, it } from "vitest";

import { normalizeQuillHtml } from
  "../../shared/normalizeQuillHtml";

function codeBlock(...lines: string[]): string {
  return (
    '<div class="ql-code-block-container" spellcheck="false">' +
    lines
      .map(
        line =>
          '<div class="ql-code-block">' +
          line +
          "</div>"
      )
      .join("") +
    "</div>"
  );
}

describe("Quill code-block normalization", () => {
  it("converts a single code line", () => {
    expect(
      normalizeQuillHtml(codeBlock("print('Hello')"))
    ).toBe(
      "<pre><code>print('Hello')</code></pre>"
    );
  });

  it("preserves multiple code lines", () => {
    expect(
      normalizeQuillHtml(
        codeBlock("const x = 10;", "console.log(x);")
      )
    ).toBe(
      "<pre><code>const x = 10;\n" +
      "console.log(x);</code></pre>"
    );
  });

  it("preserves Python indentation", () => {
    expect(
      normalizeQuillHtml(
        codeBlock(
          "def greet():",
          "    print('Hello')"
        )
      )
    ).toBe(
      "<pre><code>def greet():\n" +
      "    print('Hello')</code></pre>"
    );
  });

  it("preserves empty lines", () => {
    expect(
      normalizeQuillHtml(
        codeBlock("import numpy", "<br>", "import pandas")
      )
    ).toBe(
      "<pre><code>import numpy\n\n" +
      "import pandas</code></pre>"
    );
  });

  it("preserves leading and trailing empty lines", () => {
    expect(
      normalizeQuillHtml(
        codeBlock("<br>", "print(1)", "<br>")
      )
    ).toBe(
      "<pre><code>\nprint(1)\n</code></pre>"
    );
  });

  it("preserves escaped HTML as code text", () => {
    expect(
      normalizeQuillHtml(
        codeBlock("&lt;div&gt;Hello&lt;/div&gt;")
      )
    ).toBe(
      "<pre><code>&lt;div&gt;Hello&lt;/div&gt;" +
      "</code></pre>"
    );
  });

  it("preserves escaped script examples as text", () => {
    const result = normalizeQuillHtml(
      codeBlock(
        "&lt;script&gt;alert(1)&lt;/script&gt;"
      )
    );

    expect(result).not.toContain("<script>");

    expect(result).toContain(
      "&lt;script&gt;alert(1)&lt;/script&gt;"
    );
  });

  it("preserves Malayalam code comments", () => {
    expect(
      normalizeQuillHtml(
        codeBlock("# മലയാളം")
      )
    ).toBe(
      "<pre><code># മലയാളം</code></pre>"
    );
  });

  it("preserves surrounding paragraphs", () => {
    const input =
      "<p>Python example</p>" +
      codeBlock("print(1)") +
      "<p>Explanation</p>";

    expect(normalizeQuillHtml(input)).toBe(
      "<p>Python example</p>" +
      "<pre><code>print(1)</code></pre>" +
      "<p>Explanation</p>"
    );
  });

  it("preserves existing standard code blocks", () => {
    const input =
      "<pre><code>print(1)</code></pre>";

    expect(normalizeQuillHtml(input)).toBe(input);
  });

  it("removes internal Quill code-block classes", () => {
    const result = normalizeQuillHtml(
      codeBlock("print(1)")
    );

    expect(result).not.toContain("ql-code-block");
    expect(result).not.toContain("spellcheck");
  });

  it("produces idempotent code-block output", () => {
    const result = normalizeQuillHtml(
      codeBlock("print(1)", "print(2)")
    );

    expect(normalizeQuillHtml(result)).toBe(result);
  });

  it("does not convert unexpected executable markup", () => {
    const input = codeBlock(
      "<script>alert(1)</script>"
    );

    const result = normalizeQuillHtml(input);

    expect(result).not.toContain("<pre><code>");
  });

  it("preserves multiple independent code blocks", () => {
    const input =
      codeBlock("print(1)") +
      "<p>Next example</p>" +
      codeBlock("print(2)");

    expect(normalizeQuillHtml(input)).toBe(
      "<pre><code>print(1)</code></pre>" +
      "<p>Next example</p>" +
      "<pre><code>print(2)</code></pre>"
    );
  });
});