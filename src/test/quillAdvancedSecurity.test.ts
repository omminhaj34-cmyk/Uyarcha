import { describe, expect, it } from "vitest";

import { sanitizeArticleContent } from "../lib/sanitize";

import { sanitizeHtml } from
  "../../functions/_shared/sanitizeHtml";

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

function codeBlock(...lines: string[]): string {
  return (
    '<div class="ql-code-block-container">' +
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

function parseOutput(html: string): Document {
  return new DOMParser().parseFromString(
    html,
    "text/html"
  );
}

describe.each(sanitizers)(
  "$name advanced formatting security",
  ({ sanitize }) => {

    // ========================================
    // Nested list security
    // ========================================

    it("preserves nested bullet lists", () => {
      const input =
        '<ol><li data-list="bullet">AI</li>' +
        '<li data-list="bullet" class="ql-indent-1">' +
        "Machine Learning</li></ol>";

      expect(sanitize(input)).toBe(
        "<ul><li>AI<ul><li>Machine Learning</li>" +
        "</ul></li></ul>"
      );
    });

    it("preserves mixed nested list types", () => {
      const input =
        '<ol><li data-list="bullet">Programming</li>' +
        '<li data-list="ordered" class="ql-indent-1">' +
        "Python</li></ol>";

      expect(sanitize(input)).toBe(
        "<ul><li>Programming<ol><li>Python</li>" +
        "</ol></li></ul>"
      );
    });

    it("removes scripts from nested lists", () => {
      const input =
        '<ol><li data-list="bullet">AI</li>' +
        '<li data-list="bullet" class="ql-indent-1">' +
        "<script>alert(1)</script>ML</li></ol>";

      const result = sanitize(input);

      expect(result).not.toContain("<script");
      expect(result).not.toContain("alert(1)");
      expect(result).toContain("ML");
    });

    it("removes nested list event handlers", () => {
      const input =
        '<ol><li data-list="bullet">AI</li>' +
        '<li data-list="bullet" class="ql-indent-1" ' +
        'onclick="alert(1)">ML</li></ol>';

      const result = sanitize(input);

      expect(result).not.toContain("onclick");
      expect(result).toContain("ML");
    });

    it("removes unsafe links from nested lists", () => {
      const input =
        '<ol><li data-list="bullet">AI</li>' +
        '<li data-list="bullet" class="ql-indent-1">' +
        '<a href="javascript:alert(1)">ML</a>' +
        "</li></ol>";

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("a")?.hasAttribute("href")
      ).toBe(false);

      expect(document.body.textContent).toContain("ML");
    });

    // ========================================
    // Checklist security
    // ========================================

    it("preserves checked and unchecked states", () => {
      const input =
        '<ol><li data-list="checked">Python</li>' +
        '<li data-list="unchecked">React</li></ol>';

      expect(sanitize(input)).toBe(
        "<ul><li>☑ Python</li>" +
        "<li>☐ React</li></ul>"
      );
    });

    it("removes scripts from checklist items", () => {
      const input =
        '<ol><li data-list="checked">' +
        "<script>alert(1)</script>Python</li></ol>";

      const result = sanitize(input);

      expect(result).not.toContain("<script");
      expect(result).not.toContain("alert(1)");
      expect(result).toContain("☑ Python");
    });

    it("removes checklist event handlers", () => {
      const input =
        '<ol><li data-list="unchecked" ' +
        'onclick="alert(1)">Python</li></ol>';

      const result = sanitize(input);

      expect(result).not.toContain("onclick");
      expect(result).toContain("☐ Python");
    });

    it("removes encoded unsafe checklist links", () => {
      const input =
        '<ol><li data-list="checked">' +
        '<a href="java&#x73;cript:alert(1)">' +
        "Python</a></li></ol>";

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("a")?.hasAttribute("href")
      ).toBe(false);

      expect(document.body.textContent).toContain(
        "☑ Python"
      );
    });

    it("does not introduce interactive controls", () => {
      const input =
        '<ol><li data-list="checked">Python</li></ol>';

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector(
          "input, button, [contenteditable]"
        )
      ).toBeNull();
    });

    // ========================================
    // Code-block security
    // ========================================

    it("preserves multiline programming code", () => {
      const input = codeBlock(
        "def greet():",
        "    print('Hello')"
      );

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("pre > code")?.textContent
      ).toBe(
        "def greet():\n    print('Hello')"
      );
    });

    it("preserves blank code lines", () => {
      const input = codeBlock(
        "import numpy",
        "<br>",
        "import pandas"
      );

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("pre > code")?.textContent
      ).toBe(
        "import numpy\n\nimport pandas"
      );
    });

    it("preserves escaped script examples as text", () => {
      const input = codeBlock(
        "&lt;script&gt;alert(1)&lt;/script&gt;"
      );

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("script")
      ).toBeNull();

      expect(
        document.querySelector("pre > code")?.textContent
      ).toBe(
        "<script>alert(1)</script>"
      );
    });

    it("removes executable script markup in code containers", () => {
      const input = codeBlock(
        "<script>alert(1)</script>"
      );

      const result = sanitize(input);

      expect(result).not.toContain("<script");
      expect(result).not.toContain("alert(1)");
    });

    it("removes image event handlers in code containers", () => {
      const input = codeBlock(
        '<img src="https://example.com/image.png" ' +
        'onerror="alert(1)">'
      );

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("[onerror]")
      ).toBeNull();
    });

    it("preserves escaped HTML examples", () => {
      const input = codeBlock(
        "&lt;div&gt;Hello&lt;/div&gt;"
      );

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("pre > code")?.textContent
      ).toBe(
        "<div>Hello</div>"
      );

      expect(
        document.querySelector("pre > code > div")
      ).toBeNull();
    });

    it("removes unsafe SVG inside code containers", () => {
      const input = codeBlock(
        '<svg onload="alert(1)"></svg>'
      );

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("svg, [onload]")
      ).toBeNull();
    });

    // ========================================
    // Mixed formatting and stability
    // ========================================

    it("preserves Malayalam advanced formatting", () => {
      const input =
        '<ol><li data-list="checked">മലയാളം</li>' +
        '<li data-list="unchecked" class="ql-indent-1">' +
        "പഠനം</li></ol>" +
        codeBlock("# മലയാളം");

      const result = sanitize(input);

      expect(result).toContain("☑ മലയാളം");
      expect(result).toContain("☐ പഠനം");
      expect(result).toContain("# മലയാളം");
    });

    it("preserves combined advanced formatting", () => {
      const input =
        "<h2>Python Roadmap</h2>" +
        '<ol><li data-list="checked">Basics</li>' +
        '<li data-list="bullet" class="ql-indent-1">' +
        "Variables</li></ol>" +
        codeBlock("x = 10", "print(x)");

      const document = parseOutput(sanitize(input));

      expect(
        document.querySelector("h2")?.textContent
      ).toBe("Python Roadmap");

      expect(
        document.querySelector("ul ul li")?.textContent
      ).toBe("Variables");

      expect(
        document.querySelector("pre > code")?.textContent
      ).toBe("x = 10\nprint(x)");

      expect(document.body.textContent).toContain(
        "☑ Basics"
      );
    });

    it("removes internal Quill formatting attributes", () => {
      const input =
        '<ol><li data-list="checked">' +
        '<span class="ql-ui" contenteditable="false"></span>' +
        "Python</li>" +
        '<li data-list="bullet" class="ql-indent-1">' +
        "Variables</li></ol>" +
        codeBlock("print(1)");

      const result = sanitize(input);

      expect(result).not.toContain("data-list");
      expect(result).not.toContain("ql-indent");
      expect(result).not.toContain("ql-ui");
      expect(result).not.toContain("ql-code-block");
      expect(result).not.toContain("contenteditable");
    });

    it("produces stable advanced sanitized output", () => {
      const input =
        '<ol><li data-list="checked">Python</li>' +
        '<li data-list="bullet" class="ql-indent-1">' +
        "Variables</li></ol>" +
        codeBlock("print(1)", "print(2)");

      const result = sanitize(input);

      expect(sanitize(result)).toBe(result);
    });
  }
);

// ========================================
// Client/server semantic consistency
// ========================================

describe("Advanced sanitizer consistency", () => {
  it("produces equivalent nested list structure", () => {
    const input =
      '<ol><li data-list="bullet">AI</li>' +
      '<li data-list="ordered" class="ql-indent-1">' +
      "ML</li></ol>";

    const client = parseOutput(
      sanitizeArticleContent(input)
    );

    const server = parseOutput(
      sanitizeHtml(input)
    );

    expect(client.body.innerHTML).toBe(
      server.body.innerHTML
    );
  });

  it("preserves equivalent checklist content", () => {
    const input =
      '<ol><li data-list="checked">Python</li>' +
      '<li data-list="unchecked">React</li></ol>';

    const client = parseOutput(
      sanitizeArticleContent(input)
    );

    const server = parseOutput(
      sanitizeHtml(input)
    );

    expect(client.body.innerHTML).toBe(
      server.body.innerHTML
    );
  });

  it("preserves equivalent code text", () => {
    const input = codeBlock(
      "def greet():",
      "    print('Hello')",
      "&lt;div&gt;Example&lt;/div&gt;"
    );

    const client = parseOutput(
      sanitizeArticleContent(input)
    );

    const server = parseOutput(
      sanitizeHtml(input)
    );

    expect(
      client.querySelector("pre > code")?.textContent
    ).toBe(
      server.querySelector("pre > code")?.textContent
    );
  });

  it("preserves equivalent multilingual content", () => {
    const input =
      '<ol><li data-list="checked">മലയാളം</li>' +
      '<li data-list="unchecked">Python</li></ol>' +
      codeBlock("# മലയാളം");

    const client = parseOutput(
      sanitizeArticleContent(input)
    );

    const server = parseOutput(
      sanitizeHtml(input)
    );

    expect(client.body.textContent).toBe(
      server.body.textContent
    );
  });
});