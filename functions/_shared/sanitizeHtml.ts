import { normalizeQuillHtml } from "../../shared/normalizeQuillHtml";
import { parseFragment } from "parse5";
import type { DefaultTreeAdapterMap } from "parse5";
import { escapeMarkup } from "./pages";

type Node = DefaultTreeAdapterMap["childNode"];

const MAX_HTML_LENGTH = 500_000;
const MAX_DEPTH = 100;

const allowedTags = new Set([
  "h1", "h2", "h3", "h4", "h5", "h6",
  "p", "br", "span", "hr",
  "ul", "ol", "li",
  "a", "img", "blockquote",
  "code", "pre",
  "b", "strong", "i", "em", "u"
]);

const blockedTags = new Set([
  "script", "style", "iframe",
  "object", "embed", "template",
  "svg", "math", "noscript",
  "form", "textarea"
]);

const voidTags = new Set([
  "br", "hr", "img"
]);

function safeUrl(
  value: string,
  image = false
): string | undefined {
  const url = value.trim();

  const hasUnsafeCharacters = Array.from(url).some(char => {
    const code = char.charCodeAt(0);

    return code <= 32 || code === 127 || code === 92;
  });

  if (!url || hasUnsafeCharacters) {
    return undefined;
  }

  if (url.startsWith("/") && !url.startsWith("//")) {
    return url;
  }

  if (!image && url.startsWith("#")) {
    return url;
  }

  try {
    const parsed = new URL(url);

    const allowedProtocols = image
      ? ["https:"]
      : ["https:", "http:", "mailto:", "tel:"];

    if (!allowedProtocols.includes(parsed.protocol)) {
      return undefined;
    }

    if (parsed.username || parsed.password) {
      return undefined;
    }

    return url;
  } catch {
    return undefined;
  }
}

function renderNode(node: Node, depth = 0): string {
  if (depth > MAX_DEPTH) {
    throw new Error("Article HTML nesting limit exceeded");
  }

  if (node.nodeName === "#text" && "value" in node) {
    return escapeMarkup(node.value);
  }

  if (!("tagName" in node)) {
    return "";
  }

  if (
    node.namespaceURI !==
    "http://www.w3.org/1999/xhtml"
  ) {
    return "";
  }

  const tag = node.tagName.toLowerCase();

  if (blockedTags.has(tag)) {
    return "";
  }

  const children = node.childNodes
    .map(child => renderNode(child, depth + 1))
    .join("");

  if (!allowedTags.has(tag)) {
    return children;
  }

  const attributes: string[] = [];

  for (const attr of node.attrs) {
    if (attr.namespace || attr.prefix) {
      continue;
    }

    const name = attr.name.toLowerCase();
    const value = attr.value;

    if (name === "title") {
      attributes.push(
        `title="${escapeMarkup(value)}"`
      );
    }

    if (tag === "a" && name === "href") {
      const href = safeUrl(value);

      if (href) {
        attributes.push(
          `href="${escapeMarkup(href)}"`
        );
      }
    }

    if (tag === "img" && name === "src") {
      const src = safeUrl(value, true);

      if (src) {
        attributes.push(
          `src="${escapeMarkup(src)}"`
        );
      }
    }

    if (tag === "img" && name === "alt") {
      attributes.push(
        `alt="${escapeMarkup(value)}"`
      );
    }

    if (
      tag === "img" &&
      ["width", "height"].includes(name) &&
      /^\d{1,4}$/.test(value)
    ) {
      attributes.push(`${name}="${value}"`);
    }
  }

  if (tag === "a") {
    attributes.push(
      'rel="noopener noreferrer"',
      'target="_blank"'
    );
  }

  if (tag === "img") {
    if (!attributes.some(a => a.startsWith("src="))) {
      return "";
    }

    attributes.push('loading="lazy"');
  }

  const opening = attributes.length
    ? `<${tag} ${attributes.join(" ")}>`
    : `<${tag}>`;

  if (voidTags.has(tag)) {
    return opening;
  }

  return `${opening}${children}</${tag}>`;
}

export function sanitizeHtml(
  html: string | null | undefined
): string {
  if (!html) {
    return "";
  }

  if (html.length > MAX_HTML_LENGTH) {
    throw new Error("Article HTML size limit exceeded");
  }

  const fragment = parseFragment(normalizeQuillHtml(html));

  return fragment.childNodes
    .map(node => renderNode(node))
    .join("");
}