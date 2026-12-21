import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { JSDOM } from "jsdom";
import { auditHtmlDocuments } from "../src/lib/linkAudit";

const dom = new JSDOM();
if (typeof globalThis.DOMParser === "undefined") {
  globalThis.DOMParser = dom.window.DOMParser;
}

const distDir = path.resolve("dist");
if (!existsSync(distDir)) {
  console.error(`Build output directory not found: ${distDir}. Run npm run build first.`);
  process.exitCode = 1;
} else {
  const allFiles = (readdirSync(distDir, { recursive: true }) as string[]).map((file) =>
    file.split(path.sep).join("/"),
  );
  const existingPaths = new Set(allFiles);
  const documents = allFiles
    .filter((file) => file.endsWith(".html"))
    .map((relFile) => ({
      relFile,
      html: readFileSync(path.join(distDir, relFile), "utf8"),
    }));

  const report = auditHtmlDocuments(documents, existingPaths);
  if (report.errors.length > 0) {
    console.error(`Link/a11y audit failed with ${report.errors.length} issue(s):`);
    for (const err of report.errors) {
      console.error(" - " + err);
    }
    process.exitCode = 1;
  } else {
    console.log(
      `Checked ${report.filesChecked} HTML files and ${report.linksChecked} internal links: 0 broken links or accessibility errors.`,
    );
  }
}
