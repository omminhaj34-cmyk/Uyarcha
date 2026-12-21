import { parseFragment, serialize, type DefaultTreeAdapterMap } from "parse5";

type Child = DefaultTreeAdapterMap["childNode"];

function visit(node: Child): void {
  if ("tagName" in node) {
    if (node.tagName === "h1") {
      node.tagName = "h2";
    }
    for (const child of node.childNodes) {
      visit(child);
    }
  }
}

/** Demotes any <h1> inside rich-text body fragments to <h2> so pages keep a single document <h1>. */
export function demoteTopLevelHeadings(html: string): string {
  if (!html || !/<h1[\s>]/i.test(html)) {
    return html;
  }

  const fragment = parseFragment(html);
  for (const child of fragment.childNodes) {
    visit(child);
  }
  return serialize(fragment);
}
