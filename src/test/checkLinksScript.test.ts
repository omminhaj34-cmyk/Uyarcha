import { describe, expect, it } from "vitest";
import { auditHtmlDocuments } from "@/lib/linkAudit";

describe("check-links HTML auditor", () => {
  it("passes on valid trailing-slash links, single H1, and descriptive image alt text", () => {
    const report = auditHtmlDocuments(
      [
        {
          relFile: "index.html",
          html: '<html><body><h1>Uyarcha</h1><a href="/about/">About</a><img src="/a.jpg" alt="Hero"></body></html>',
        },
        {
          relFile: "about/index.html",
          html: '<html><body><h1>About</h1><a href="/">Home</a></body></html>',
        },
      ],
      new Set(["index.html", "about/index.html"]),
    );

    expect(report.filesChecked).toBe(2);
    expect(report.linksChecked).toBe(2);
    expect(report.errors).toEqual([]);
  });

  it("reports missing trailing slashes, broken internal links, missing image alt, and duplicate h1s", () => {
    const report = auditHtmlDocuments(
      [
        {
          relFile: "index.html",
          html: '<html><body><h1>One</h1><h1>Two</h1><a href="/about">About</a><a href="/nonexistent/">Missing</a><img src="/x.jpg"></body></html>',
        },
      ],
      new Set(["index.html"]),
    );

    expect(report.errors.some((e) => e.includes("<h1>"))).toBe(true);
    expect(report.errors.some((e) => e.includes("missing descriptive alt"))).toBe(true);
    expect(report.errors.some((e) => e.includes("missing trailing slash"))).toBe(true);
    expect(report.errors.some((e) => e.includes("broken internal link"))).toBe(true);
  });
});
